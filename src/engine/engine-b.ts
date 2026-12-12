import type { RouteAdvice, SessionState } from "../core/types.js";
import { cheapestModel, strongestModel } from "../policy/apply.js";
import type { Policy } from "../policy/types.js";
import type { RoutingEngine } from "./interface.js";

export interface EngineBUsage {
	inputTokens: number;
	outputTokens: number;
	latencyMs: number;
	costUsd: number;
	backend: "classify" | "http" | "fallback";
}

export interface EngineBDeps {
	/** Optional Pi classify() wrapper. Tests inject a stub. */
	classify?: (prompt: string, signal?: AbortSignal) => Promise<RouteAdvice | null>;
	fetchImpl?: typeof fetch;
	now?: () => number;
	onUsage?: (usage: EngineBUsage) => void;
}

const ENGINE_B_INPUT = 0.1 / 1_000_000;
const ENGINE_B_OUTPUT = 0.5 / 1_000_000;

/**
 * Hosted advisor. Uses a classify() hook when the host provides one (Jev via Pi's
 * modelRegistry, if present). Otherwise a short Haiku 5.5 HTTP call. On any failure
 * it returns null so decide() keeps Engine A's answer / stay. It cannot apply floors.
 */
export function createEngineB(policy: Policy, deps: EngineBDeps = {}): RoutingEngine {
	return {
		id: "engine-b",
		async advise(state: SessionState): Promise<RouteAdvice | null> {
			const started = (deps.now ?? Date.now)();
			try {
				if (deps.classify) {
					const advice = await deps.classify(state.taskText.slice(0, 8_000));
					record(deps, started, "classify", 800, 64);
					return clampAdvice(policy, advice);
				}
				const key = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY;
				if (!key) {
					record(deps, started, "fallback", 0, 0);
					return null;
				}
				const fetchFn = deps.fetchImpl ?? fetch;
				const advisorModel = "gemini-2.5-flash-lite";
				const prompt = [
					"Recommend one coding model from the allowed list as JSON only: {provider, modelId, effort, confidence, reason}.",
					"You are advisory only; do not mention policy floors.",
					JSON.stringify({
						allowed: policy.allowed_models.map((m) => m.id),
						task: state.taskText.slice(0, 8_000),
						signals: state.signals,
						paths: state.touchedPaths.slice(0, 40),
					}),
				].join("\n");
				const url = `https://generativelanguage.googleapis.com/v1beta/models/${advisorModel}:generateContent?key=${encodeURIComponent(key)}`;
				const res = await fetchFn(url, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						contents: [{ role: "user", parts: [{ text: prompt }] }],
						generationConfig: { maxOutputTokens: 256, temperature: 0.2 },
					}),
				});
				const json = (await res.json()) as {
					candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
					usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
				};
				const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
				const parsed = extractJson(text);
				record(
					deps,
					started,
					"http",
					json.usageMetadata?.promptTokenCount ?? 0,
					json.usageMetadata?.candidatesTokenCount ?? 0,
				);
				return clampAdvice(policy, parsed);
			} catch {
				record(deps, started, "fallback", 0, 0);
				return null;
			}
		},
	};
}

function record(
	deps: EngineBDeps,
	started: number,
	backend: EngineBUsage["backend"],
	inputTokens: number,
	outputTokens: number,
): void {
	const latencyMs = Math.max(0, (deps.now ?? Date.now)() - started);
	deps.onUsage?.({
		inputTokens,
		outputTokens,
		latencyMs,
		costUsd: inputTokens * ENGINE_B_INPUT + outputTokens * ENGINE_B_OUTPUT,
		backend,
	});
}

function extractJson(text: string): RouteAdvice | null {
	const match = text.match(/\{[\s\S]*\}/);
	if (!match) return null;
	try {
		const parsed = JSON.parse(match[0]) as Partial<RouteAdvice>;
		if (!parsed.provider || !parsed.modelId) return null;
		return {
			provider: String(parsed.provider),
			modelId: String(parsed.modelId),
			effort: parsed.effort ?? "low",
			confidence: Number(parsed.confidence ?? 0.5),
			reason: String(parsed.reason ?? "engine-b"),
		};
	} catch {
		return null;
	}
}

function clampAdvice(policy: Policy, advice: RouteAdvice | null): RouteAdvice | null {
	if (!advice) return null;
	const allowed = policy.allowed_models.find(
		(m) => m.provider === advice.provider && m.modelId === advice.modelId,
	);
	if (allowed) return { ...advice, reason: `engine-b: ${advice.reason}` };
	const fallback = strongestModel(policy);
	return {
		provider: fallback.provider,
		modelId: fallback.modelId,
		effort: fallback.defaultEffort,
		confidence: 0.3,
		reason: `engine-b: unknown model ${advice.provider}/${advice.modelId}; mapped to ${fallback.id}`,
	};
}

export function engineBFallbackAdvice(policy: Policy): RouteAdvice {
	const cheap = cheapestModel(policy);
	return {
		provider: cheap.provider,
		modelId: cheap.modelId,
		effort: cheap.defaultEffort,
		confidence: 0,
		reason: "engine-b unavailable",
	};
}
