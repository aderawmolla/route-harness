import type { Policy } from "./types.js";

/**
 * Canonical policy. POLICY.md and policy.yaml must describe this object.
 * Version 3: step-up is enforced in applyPolicy; cold-cache prefer-cheaper is explicit.
 */
export const DEFAULT_POLICY: Policy = {
	policy_version: 3,
	allowed_models: [
		{
			id: "openai/gpt-5.5",
			provider: "openai",
			modelId: "gpt-5.5",
			tier: "strong",
			defaultEffort: "medium",
		},
		{
			id: "google/gemini-3.8-flash",
			provider: "google",
			modelId: "gemini-3.8-flash",
			tier: "standard",
			defaultEffort: "low",
		},
		{
			id: "google/gemini-2.5-flash-lite",
			provider: "google",
			modelId: "gemini-2.5-flash-lite",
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
	cold_cache: {
		prefer_cheaper: true,
	},
	no_switch: ["during_compaction", "routing_disabled", "same_model"],
	cross_provider_cache: false,
	subtask: {
		enabled: true,
		min_prefix_tokens: 8_000,
	},
};
