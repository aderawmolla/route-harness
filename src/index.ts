/**
 * routed-harness — Pi extension.
 *
 * Routing happens in registerVirtualModel().route(), which Pi calls before every
 * LLM request when the session is on routed/best. That is when a model change
 * takes effect: the next provider call. We do not rewrite conversation messages.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ExtensionAPI, ExtensionContext, ModelRouteRequest } from "@earendil-works/pi-coding-agent";
import type { Model } from "@earendil-works/pi-ai";
import { routeStatusText } from "./commands/route.js";
import { loadPrices } from "./cost/prices.js";
import type { ModelRef, ReportedUsage, TaskReceipt } from "./core/types.js";
import { createEngineA } from "./engine/engine-a.js";
import { createEngineB } from "./engine/engine-b.js";
import type { RoutingEngine } from "./engine/interface.js";
import { loadPolicy } from "./policy/load.js";
import { cheapestModel } from "./policy/apply.js";
import { buildReceipt } from "./receipt/build.js";
import { decide, explainStayVsSwitch } from "./routing/decide.js";
import { RouterSession } from "./session.js";
import { appendJsonl } from "./trace/record.js";

const VIRTUAL = { provider: "routed", id: "best" } as const;

export default function routedHarness(pi: ExtensionAPI): void {
	const policy = loadPolicy();
	const prices = loadPrices();
	const session = new RouterSession();
	const engineA = createEngineA(policy);
	const engineB = createEngineB(policy);
	const engine = (): RoutingEngine => (session.engineId === "engine-b" ? engineB : engineA);

	pi.registerVirtualModel({
		provider: VIRTUAL.provider,
		id: VIRTUAL.id,
		name: "Routed Harness",
		thinkingLevels: ["off", "low", "medium", "high"],
		contextWindow: 200_000,
		maxTokens: 64_000,
		async route(request, ctx) {
			return routeOne(pi, ctx, request, session, policy, prices, engine());
		},
	});

	pi.on("session_start", (_event, ctx) => {
		session.cwd = ctx.cwd;
		session.sessionId = ctx.sessionManager.getSessionId();
		ctx.ui.setStatus(
			"routed-harness",
			session.routingEnabled ? `on ${session.engineId}` : "off (pinned)",
		);
	});

	pi.on("session_before_compact", () => {
		session.compacting = true;
	});

	pi.on("session_compact", () => {
		session.markCompact();
	});

	pi.on("session_compact_failed", () => {
		session.compacting = false;
	});

	pi.on("turn_start", (event) => {
		session.turnIndex = event.turnIndex;
		session.signals.startTurn(event.turnIndex);
	});

	pi.on("turn_end", () => {
		session.signals.endTurn();
	});

	pi.on("input", (event) => {
		if (typeof event.text === "string" && event.text.trim()) {
			if (!session.taskText) session.taskText = event.text;
		}
	});

	pi.on("tool_call", (event) => {
		const path = extractPath(event.input);
		if (path) session.notePath(path);
	});

	pi.on("tool_execution_end", (event) => {
		const path = extractPath(event.result) ?? extractPath(undefined);
		const text = stringifyResult(event.result);
		session.signals.observeTool(event.toolName, path, event.isError, text);
		const fromText = text.match(/(?:^|[\s"`])([\w./-]+\.[a-zA-Z0-9]+)/);
		if (fromText?.[1]) session.notePath(fromText[1]);
	});

	pi.on("message_end", (event) => {
		const message = event.message as {
			role?: string;
			content?: unknown;
			usage?: {
				input?: number;
				output?: number;
				cacheRead?: number;
				cacheWrite?: number;
				cost?: { total?: number; totalFromProvider?: boolean };
			};
			provider?: string;
			model?: string;
			durationMs?: number;
			errorMessage?: string;
		};
		if (message.role === "user") {
			const text = textOf(message.content);
			if (text && !session.taskText) session.taskText = text;
		}
		if (message.role !== "assistant" || !message.usage) return;
		const usage: ReportedUsage = {
			input: message.usage.input ?? 0,
			output: message.usage.output ?? 0,
			cacheRead: message.usage.cacheRead ?? 0,
			cacheWrite: message.usage.cacheWrite ?? 0,
			costUsd: message.usage.cost?.total ?? null,
			latencyMs:
				typeof message.durationMs === "number" && Number.isFinite(message.durationMs)
					? message.durationMs
					: session.lastRouteAtMs != null
						? Date.now() - session.lastRouteAtMs
						: null,
		};
		const model: ModelRef = session.current ?? {
			provider: String(message.provider ?? "unknown"),
			modelId: String(message.model ?? "unknown"),
			effort: "medium",
		};
		session.applyUsage(usage, model);
		if (session.lastDecision) {
			appendJsonl(session.tracePath(), session.lastDecision);
		}
	});

	pi.on("agent_end", (_event, ctx) => {
		if (session.lastDecision && session.lastDecision.usage_reported === null) {
			appendJsonl(session.tracePath(), session.lastDecision);
		}
		const receipt = buildReceipt(session.records, policy, prices, "unknown");
		writeReceiptFile(session, receipt);
		ctx.ui.setStatus("routed-harness", `done sw=${receipt.switches} $${receipt.actualUsd.toFixed(3)}`);
		if (ctx.hasUI) ctx.ui.notify(formatShort(receipt), "info");
	});

	pi.registerCommand("route", {
		description: "Show routing status, or /route on|off to pin/unpin the physical model",
		handler: async (args, ctx) => {
			const token = String(args ?? "")
				.trim()
				.split(/\s+/)[0]
				?.toLowerCase();
			if (token === "off") {
				await pinOff(pi, ctx, session);
				ctx.ui.notify("routing off: current physical model is pinned", "info");
				return;
			}
			if (token === "on") {
				await pinOn(pi, ctx, session);
				ctx.ui.notify("routing on: next LLM call uses routed/best", "info");
				return;
			}
			const receipt = session.records.length
				? buildReceipt(session.records, policy, prices)
				: null;
			ctx.ui.notify(
				routeStatusText({
					enabled: session.routingEnabled,
					engineId: session.engineId,
					policyVersion: policy.policy_version,
					current: session.current,
					pinned: session.pinned,
					recent: session.records,
					receipt,
				}),
				"info",
			);
		},
	});
}

async function routeOne(
	_pi: ExtensionAPI,
	ctx: ExtensionContext,
	request: ModelRouteRequest<unknown>,
	session: RouterSession,
	policy: ReturnType<typeof loadPolicy>,
	prices: ReturnType<typeof loadPrices>,
	engine: RoutingEngine,
): Promise<{ model: Model<never>; thinkingLevel: ModelRef["effort"] }> {
	session.cwd = ctx.cwd;
	session.sessionId = ctx.sessionManager.getSessionId();
	if (!session.taskText) session.taskText = lastUserText(request.messages);
	if (request.reason === "direct") session.compacting = true;

	const prefix = ctx.getContextUsage()?.tokens ?? estimatePrefix(request.messages);
	if (!session.routingEnabled) {
		const stay = session.pinned ?? session.current ?? physicalOf(request.previous, policy);
		const model = mustFind(ctx, stay.provider, stay.modelId);
		session.current = stay;
		session.compacting = false;
		return { model, thinkingLevel: stay.effort };
	}

	const state = session.snapshot(typeof prefix === "number" ? prefix : 0);
	const result = await decide({
		policy,
		prices,
		engine,
		state,
		subtaskDir: session.subtaskDir(),
	});
	session.lastDecision = result.record;
	session.records.push(result.record);
	session.lastRouteAtMs = Date.now();
	session.current = result.selected;
	session.compactedSinceLastCall = false;
	session.cache.compactionReset = false;
	session.compacting = false;

	const model = mustFind(ctx, result.selected.provider, result.selected.modelId);
	ctx.ui.setStatus(
		"routed-harness",
		`${result.selected.provider}/${result.selected.modelId} ${result.record.policy_rule}`,
	);
	return { model, thinkingLevel: result.selected.effort };
}

async function pinOff(pi: ExtensionAPI, ctx: ExtensionContext, session: RouterSession): Promise<void> {
	const target =
		session.current ??
		(ctx.model && ctx.model.api !== "pi-virtual"
			? { provider: ctx.model.provider, modelId: ctx.model.id, effort: "medium" as const }
			: null);
	session.routingEnabled = false;
	if (!target) return;
	session.pinned = target;
	const model = ctx.modelRegistry.find(target.provider, target.modelId);
	if (model) await pi.setModel(model);
	ctx.ui.setStatus("routed-harness", "off (pinned)");
}

async function pinOn(pi: ExtensionAPI, ctx: ExtensionContext, session: RouterSession): Promise<void> {
	session.routingEnabled = true;
	session.pinned = null;
	const virtual = ctx.modelRegistry.find(VIRTUAL.provider, VIRTUAL.id);
	if (virtual) await pi.setModel(virtual);
	ctx.ui.setStatus("routed-harness", `on ${session.engineId}`);
}

function mustFind(ctx: ExtensionContext, provider: string, modelId: string): Model<never> {
	const model = ctx.modelRegistry.find(provider, modelId);
	if (!model) {
		throw new Error(`routed-harness: ${provider}/${modelId} is not in the Pi catalog`);
	}
	return model as Model<never>;
}

function physicalOf(
	previous: ModelRouteRequest["previous"],
	policy: ReturnType<typeof loadPolicy>,
): ModelRef {
	if (previous?.model) {
		return {
			provider: previous.model.provider,
			modelId: previous.model.id,
			effort: (previous.thinkingLevel as ModelRef["effort"]) ?? "medium",
		};
	}
	const cheap = cheapestModel(policy);
	return { provider: cheap.provider, modelId: cheap.modelId, effort: cheap.defaultEffort };
}

function lastUserText(messages: readonly { role?: string; content?: unknown }[]): string {
	for (let i = messages.length - 1; i >= 0; i--) {
		if (messages[i]?.role === "user") return textOf(messages[i].content);
	}
	return "";
}

function textOf(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((block) => {
			if (block && typeof block === "object" && "text" in block && typeof block.text === "string") {
				return block.text;
			}
			return "";
		})
		.join("\n");
}

function extractPath(input: unknown): string | undefined {
	if (!input || typeof input !== "object") return undefined;
	const obj = input as Record<string, unknown>;
	for (const key of ["path", "file_path", "filePath", "target_file", "file"]) {
		if (typeof obj[key] === "string") return obj[key] as string;
	}
	return undefined;
}

function stringifyResult(result: unknown): string {
	if (typeof result === "string") return result;
	try {
		return JSON.stringify(result ?? "");
	} catch {
		return "";
	}
}

function estimatePrefix(messages: readonly unknown[]): number {
	return Math.max(0, JSON.stringify(messages).length / 4);
}

function writeReceiptFile(session: RouterSession, receipt: TaskReceipt): void {
	const path = join(session.cwd, ".pi/routed-harness/receipt.json");
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");
}

function formatShort(receipt: ReturnType<typeof buildReceipt>): string {
	const delta = receipt.actualUsd - receipt.estimatedUsd;
	const drift =
		receipt.estimatedUsd === 0
			? "no estimate/actual pair"
			: `actual−estimate $${delta.toFixed(4)}`;
	return `receipt switches=${receipt.switches} estimate=$${receipt.estimatedUsd.toFixed(4)} actual=$${receipt.actualUsd.toFixed(4)} (${drift}) cacheHit=${receipt.cacheHitRate.toFixed(2)}`;
}

export { explainStayVsSwitch };
