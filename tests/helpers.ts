import type { CacheAssumptions, ModelRef, RouteAdvice, SessionState } from "../src/core/types.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { emptySignals } from "../src/signals/collector.js";

export function cache(partial: Partial<CacheAssumptions> = {}): CacheAssumptions {
	return {
		warm: false,
		provider: null,
		modelId: null,
		prefixTokens: 0,
		ttlSeconds: 300,
		lastWriteTs: null,
		compactionReset: false,
		crossModelCache: false,
		...partial,
	};
}

export function state(partial: Partial<SessionState> = {}): SessionState {
	return {
		taskId: "test-task",
		sessionId: "sess-1",
		turnIndex: 0,
		routingEnabled: true,
		compacting: false,
		compactedSinceLastCall: false,
		taskText: "fix the typo in README",
		touchedPaths: [],
		signals: emptySignals(),
		activeSignalCount: 0,
		prefixTokens: 1000,
		cache: cache(),
		current: null,
		spendUsd: 0,
		recentLatenciesMs: [],
		engineId: "engine-a",
		policyVersion: DEFAULT_POLICY.policy_version,
		...partial,
	};
}

export function strong(effort: ModelRef["effort"] = "medium"): ModelRef {
	return { provider: "openai", modelId: "gpt-5.5", effort };
}

/** @deprecated use strong() */
export const sonnet = strong;

export function cheap(effort: ModelRef["effort"] = "low"): ModelRef {
	return { provider: "google", modelId: "gemini-2.5-flash-lite", effort };
}

/** @deprecated use cheap() */
export const luna = cheap;

export function cheapAdvice(): RouteAdvice {
	return {
		provider: "google",
		modelId: "gemini-2.5-flash-lite",
		effort: "low",
		confidence: 0.9,
		reason: "use the cheap model",
	};
}
