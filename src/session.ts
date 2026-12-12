import { join } from "node:path";
import type { CacheAssumptions, DecisionRecord, ModelRef, ReportedUsage, SessionState } from "./core/types.js";
import { DEFAULT_POLICY } from "./policy/defaults.js";
import { activeSignalCount, SignalCollector } from "./signals/collector.js";

export class RouterSession {
	routingEnabled = process.env.ROUTED_HARNESS !== "off";
	pinned: ModelRef | null = null;
	compacting = false;
	compactedSinceLastCall = false;
	taskId = process.env.ROUTED_HARNESS_TASK_ID ?? "local";
	sessionId = "unknown";
	turnIndex = -1;
	taskText = "";
	touchedPaths: string[] = [];
	current: ModelRef | null = null;
	spendUsd = 0;
	recentLatenciesMs: number[] = [];
	engineId = process.env.ROUTED_HARNESS_ENGINE === "engine-b" ? "engine-b" : "engine-a";
	signals = new SignalCollector();
	records: DecisionRecord[] = [];
	lastDecision: DecisionRecord | null = null;
	cache: CacheAssumptions = {
		warm: false,
		provider: null,
		modelId: null,
		prefixTokens: 0,
		ttlSeconds: null,
		lastWriteTs: null,
		compactionReset: false,
		crossModelCache: false,
	};
	cwd = process.cwd();
	pendingUsage: ReportedUsage | null = null;
	lastRouteAtMs: number | null = null;

	tracePath(): string {
		return process.env.ROUTED_HARNESS_TRACE ?? join(this.cwd, ".pi/routed-harness/decisions.jsonl");
	}

	subtaskDir(): string {
		return join(this.cwd, ".pi/routed-harness/subtasks");
	}

	notePath(path: string): void {
		const n = path.replaceAll("\\", "/");
		if (n && !this.touchedPaths.includes(n)) this.touchedPaths.push(n);
	}

	snapshot(prefixTokens: number): SessionState {
		const signals = { ...this.signals.signals };
		this.cache.prefixTokens = prefixTokens;
		return {
			taskId: this.taskId,
			sessionId: this.sessionId,
			turnIndex: this.turnIndex,
			routingEnabled: this.routingEnabled,
			compacting: this.compacting,
			compactedSinceLastCall: this.compactedSinceLastCall,
			taskText: this.taskText,
			touchedPaths: [...this.touchedPaths],
			signals,
			activeSignalCount: activeSignalCount(signals),
			prefixTokens,
			cache: { ...this.cache },
			current: this.current ? { ...this.current } : null,
			spendUsd: this.spendUsd,
			recentLatenciesMs: [...this.recentLatenciesMs],
			engineId: this.engineId,
			policyVersion: DEFAULT_POLICY.policy_version,
		};
	}

	markCompact(): void {
		this.compacting = false;
		this.compactedSinceLastCall = true;
		this.cache.warm = false;
		this.cache.compactionReset = true;
		this.cache.lastWriteTs = null;
	}

	applyUsage(usage: ReportedUsage, model: ModelRef): void {
		this.spendUsd += usage.costUsd ?? 0;
		if (usage.latencyMs != null) this.recentLatenciesMs.push(usage.latencyMs);
		this.pendingUsage = usage;
		if (this.lastDecision) this.lastDecision.usage_reported = usage;
		if (usage.cacheRead > 0 || usage.cacheWrite > 0) {
			this.cache.warm = usage.cacheRead > 0;
			this.cache.provider = model.provider;
			this.cache.modelId = model.modelId;
			this.cache.lastWriteTs = new Date().toISOString();
			this.cache.compactionReset = false;
		}
	}
}
