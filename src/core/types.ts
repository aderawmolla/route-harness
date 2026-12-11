/** Shared types for the routed-harness plugin. No Pi imports here so tests stay offline. */

export type ReasoningEffort =
	| "off"
	| "minimal"
	| "low"
	| "medium"
	| "high"
	| "xhigh"
	| "max";

export type TierName = "economy" | "standard" | "strong";

export interface ModelRef {
	provider: string;
	modelId: string;
	effort: ReasoningEffort;
}

export interface RouteAdvice {
	provider: string;
	modelId: string;
	effort: ReasoningEffort;
	confidence: number;
	reason: string;
	/** Engine-only; policy may ignore this. */
	wantSubtask?: boolean;
}

export interface RuntimeSignals {
	failedCommand: number;
	failingTests: number;
	repeatedRegionEdits: number;
	turnsWithoutProgress: number;
}

export interface CacheAssumptions {
	warm: boolean;
	provider: string | null;
	modelId: string | null;
	prefixTokens: number;
	ttlSeconds: number | null;
	lastWriteTs: string | null;
	compactionReset: boolean;
	crossModelCache: false;
}

export interface SessionState {
	taskId: string;
	sessionId: string;
	turnIndex: number;
	routingEnabled: boolean;
	compacting: boolean;
	compactedSinceLastCall: boolean;
	taskText: string;
	touchedPaths: string[];
	signals: RuntimeSignals;
	activeSignalCount: number;
	prefixTokens: number;
	cache: CacheAssumptions;
	current: ModelRef | null;
	spendUsd: number;
	recentLatenciesMs: number[];
	engineId: string;
	policyVersion: number;
}

export interface CostEstimate {
	usd: number;
	prefixTokens: number;
	newInputTokens: number;
	expectedOutputTokens: number;
	cachedInputUsd: number;
	uncachedInputUsd: number;
	cacheWriteUsd: number;
	outputUsd: number;
	cacheWarm: boolean;
	assumptions: string[];
}

export interface DecisionRecord {
	ts: string;
	task_id: string;
	session_id: string;
	decision_id: string;
	turn_index: number;
	routing_level: "inter_call" | "subtask";
	engine: {
		id: string;
		input: SessionState;
		output: RouteAdvice | null;
	};
	policy_rule: string;
	accepted: boolean;
	stay_estimate: CostEstimate;
	switch_estimate: CostEstimate | null;
	cache: CacheAssumptions;
	switch_loses: string[];
	subtask_spec_path: string | null;
	selected: ModelRef;
	previous: ModelRef | null;
	signals: RuntimeSignals;
	usage_reported: ReportedUsage | null;
	task_outcome: "unknown" | "pass" | "fail";
	routing_enabled: boolean;
	policy_version: number;
}

export interface ReportedUsage {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
	costUsd: number | null;
	latencyMs: number | null;
}

export interface TaskReceipt {
	taskId: string;
	outcome: "unknown" | "pass" | "fail";
	modelMix: Record<string, number>;
	switches: number;
	estimatedUsd: number;
	actualUsd: number;
	cacheHitRate: number;
	cachedInputTokens: number;
	uncachedInputTokens: number;
	outputTokens: number;
	configACounterfactualUsd: number | null;
	engineId: string;
	policyVersion: number;
}
