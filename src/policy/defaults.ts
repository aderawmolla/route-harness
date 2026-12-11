import type { Policy } from "./types.js";

/**
 * Canonical policy. POLICY.md and policy.yaml must describe this object.
 * Version 2 is the implemented policy (scaffold was version 1, YAML-only).
 */
export const DEFAULT_POLICY: Policy = {
	policy_version: 2,
	allowed_models: [
		{
			id: "anthropic/claude-sonnet-5-5",
			provider: "anthropic",
			modelId: "claude-sonnet-5-5",
			tier: "strong",
			defaultEffort: "medium",
		},
		{
			id: "anthropic/claude-haiku-5-5",
			provider: "anthropic",
			modelId: "claude-haiku-5-5",
			tier: "standard",
			defaultEffort: "low",
		},
		{
			id: "openai/gpt-6-luna",
			provider: "openai",
			modelId: "gpt-6-luna",
			tier: "economy",
			defaultEffort: "low",
		},
	],
	cost_ceiling_per_task_usd: 2.0,
	latency_target_p95_ms_per_llm_call: 60_000,
	path_floors: [
		{ pathPrefix: "payments/", minimumTier: "strong" },
		{ pathPrefix: "auth/", minimumTier: "strong" },
	],
	tiers: {
		strong: { rank: 3, min_effort: "medium" },
		standard: { rank: 2, min_effort: "low" },
		economy: { rank: 1, min_effort: "off" },
	},
	step_up: {
		require_signal_count: 2,
		signals: [
			"failed_command",
			"failing_tests",
			"repeated_region_edits",
			"turns_without_progress",
		],
	},
	step_down: {
		require_quiet_signals: true,
		quiet_turns: 2,
		cost_model_may_veto: true,
	},
	no_switch: ["during_compaction", "routing_disabled", "same_model"],
	cross_provider_cache: false,
	subtask: {
		enabled: true,
		min_prefix_tokens: 8_000,
	},
};
