import type { ReasoningEffort, TierName } from "../core/types.js";

export interface AllowedModel {
	id: string;
	provider: string;
	modelId: string;
	tier: TierName;
	defaultEffort: ReasoningEffort;
}

export interface PathFloor {
	pathPrefix: string;
	minimumTier: TierName;
}

export interface Policy {
	policy_version: number;
	allowed_models: AllowedModel[];
	cost_ceiling_per_task_usd: number;
	latency_target_p95_ms_per_llm_call: number;
	path_floors: PathFloor[];
	tiers: Record<TierName, { rank: number; min_effort: ReasoningEffort }>;
	step_up: {
		require_signal_count: number;
		signals: string[];
	};
	step_down: {
		require_quiet_signals: true;
		quiet_turns: number;
		cost_model_may_veto: true;
	};
	/** When the stay prefix is cold, prefer the cheapest model still at/above the path floor. */
	cold_cache: {
		prefer_cheaper: boolean;
	};
	no_switch: Array<"during_compaction" | "routing_disabled" | "same_model">;
	cross_provider_cache: false;
	subtask: {
		enabled: boolean;
		min_prefix_tokens: number;
	};
}

export interface PolicyDecision {
	model: AllowedModel;
	effort: ReasoningEffort;
	rule: string;
	acceptedEngineAdvice: boolean;
	floorApplied: boolean;
	wantSubtask: boolean;
}
