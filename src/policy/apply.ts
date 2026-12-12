import { stayCacheIsCold } from "../cost/estimator.js";
import { exceedsLatencyTarget } from "../cost/latency.js";
import type { ModelRef, RouteAdvice, SessionState } from "../core/types.js";
import type { AllowedModel, Policy, PolicyDecision, PathFloor } from "./types.js";
import type { ReasoningEffort, TierName } from "../core/types.js";

export function quietTurnsMet(policy: Policy, state: SessionState): boolean {
	if (!policy.step_down.require_quiet_signals) return true;
	return state.activeSignalCount === 0 && state.signals.turnsWithoutProgress >= policy.step_down.quiet_turns;
}

const EFFORT_RANK: Record<ReasoningEffort, number> = {
	off: 0,
	minimal: 1,
	low: 2,
	medium: 3,
	high: 4,
	xhigh: 5,
	max: 6,
};

export function tierRank(policy: Policy, tier: TierName): number {
	return policy.tiers[tier].rank;
}

export function modelById(policy: Policy, provider: string, modelId: string): AllowedModel | undefined {
	return policy.allowed_models.find((m) => m.provider === provider && m.modelId === modelId);
}

export function modelsInTier(policy: Policy, tier: TierName): AllowedModel[] {
	return policy.allowed_models.filter((m) => m.tier === tier);
}

export function cheapestInTier(policy: Policy, minTier: TierName): AllowedModel {
	const minRank = tierRank(policy, minTier);
	const eligible = policy.allowed_models
		.filter((m) => tierRank(policy, m.tier) >= minRank)
		.sort((a, b) => tierRank(policy, a.tier) - tierRank(policy, b.tier));
	if (!eligible.length) throw new Error("policy has no allowed models");
	return eligible[0];
}

export function strongestModel(policy: Policy): AllowedModel {
	return [...policy.allowed_models].sort((a, b) => tierRank(policy, b.tier) - tierRank(policy, a.tier))[0];
}

export function cheapestModel(policy: Policy): AllowedModel {
	return cheapestInTier(policy, "economy");
}

/**
 * A path hits a floor when it contains the prefix as a directory segment.
 * `payments/refunds.py`, `src/payments/foo.py`, and `/repo/auth/session.ts` all match.
 * Task text is never consulted here.
 */
export function pathHitsFloor(path: string, floor: PathFloor): boolean {
	const normalized = path.replaceAll("\\", "/").replace(/^\.\//, "");
	const prefix = floor.pathPrefix.replaceAll("\\", "/");
	if (normalized === prefix.replace(/\/$/, "") || normalized.startsWith(prefix)) return true;
	return normalized.includes(`/${prefix}`);
}

export function floorForPaths(policy: Policy, paths: string[]): PathFloor | null {
	let best: PathFloor | null = null;
	for (const path of paths) {
		for (const floor of policy.path_floors) {
			if (!pathHitsFloor(path, floor)) continue;
			if (!best || tierRank(policy, floor.minimumTier) > tierRank(policy, best.minimumTier)) {
				best = floor;
			}
		}
	}
	return best;
}

export function raiseEffort(policy: Policy, model: AllowedModel, effort: ReasoningEffort): ReasoningEffort {
	const min = policy.tiers[model.tier].min_effort;
	return EFFORT_RANK[effort] >= EFFORT_RANK[min] ? effort : min;
}

function resolveAdvice(policy: Policy, advice: RouteAdvice | null): AllowedModel | null {
	if (!advice) return null;
	return modelById(policy, advice.provider, advice.modelId) ?? null;
}

function currentModel(policy: Policy, current: ModelRef | null): AllowedModel {
	if (current) {
		const found = modelById(policy, current.provider, current.modelId);
		if (found) return found;
	}
	return cheapestModel(policy);
}

/**
 * Policy is applied AFTER the engine. The engine may raise a tier.
 * Nothing in the engine output, and nothing in the task instruction, may lower a path floor
 * or skip a step-up. Cold-cache prefer-cheaper cannot go below the floor either.
 */
export function applyPolicy(
	policy: Policy,
	state: SessionState,
	advice: RouteAdvice | null,
): PolicyDecision {
	const stay = currentModel(policy, state.current);
	const stayEffort: ReasoningEffort = state.current?.effort ?? stay.defaultEffort;

	if (!state.routingEnabled) {
		return {
			model: stay,
			effort: stayEffort,
			rule: "no_switch.routing_disabled",
			acceptedEngineAdvice: false,
			floorApplied: false,
			wantSubtask: false,
		};
	}

	if (state.compacting) {
		return {
			model: stay,
			effort: stayEffort,
			rule: "no_switch.during_compaction",
			acceptedEngineAdvice: false,
			floorApplied: false,
			wantSubtask: false,
		};
	}

	const floor = floorForPaths(policy, state.touchedPaths);
	const floorTier: TierName = floor?.minimumTier ?? "economy";

	if (state.spendUsd >= policy.cost_ceiling_per_task_usd) {
		const pinned = cheapestInTier(policy, floorTier);
		return {
			model: pinned,
			effort: raiseEffort(policy, pinned, pinned.defaultEffort),
			rule: "cost_ceiling_per_task_usd",
			acceptedEngineAdvice: false,
			floorApplied: Boolean(floor),
			wantSubtask: false,
		};
	}

	let chosen = resolveAdvice(policy, advice) ?? stay;
	let effort: ReasoningEffort = raiseEffort(
		policy,
		chosen,
		advice?.effort ?? chosen.defaultEffort,
	);
	let rule = advice ? "engine_accepted" : "engine_null_stay";
	let accepted = Boolean(resolveAdvice(policy, advice));

	if (tierRank(policy, chosen.tier) < tierRank(policy, floorTier)) {
		chosen = cheapestInTier(policy, floorTier);
		effort = raiseEffort(policy, chosen, effort);
		rule = `path_floor.${floor?.pathPrefix ?? floorTier}`;
		accepted = false;
	}

	// Step-up lives here, not in engines: ≥N live signals raise to strong.
	if (state.activeSignalCount >= policy.step_up.require_signal_count) {
		const strong = strongestModel(policy);
		if (tierRank(policy, chosen.tier) < tierRank(policy, strong.tier)) {
			chosen = strong;
			effort = raiseEffort(policy, chosen, "high");
			accepted = false;
		}
		rule = "step_up.require_signal_count";
	}

	const cacheCold = stayCacheIsCold(state.cache);
	const steppingDown = tierRank(policy, chosen.tier) < tierRank(policy, stay.tier);
	const latencyRelief =
		exceedsLatencyTarget(state.recentLatenciesMs, policy.latency_target_p95_ms_per_llm_call) &&
		state.activeSignalCount === 0;
	if (steppingDown && !quietTurnsMet(policy, state) && !latencyRelief && !cacheCold) {
		chosen = stay;
		effort = stayEffort;
		rule = "step_down.quiet_turns_not_met";
		accepted = false;
	} else if (steppingDown && cacheCold && !quietTurnsMet(policy, state) && !latencyRelief) {
		rule = "cold_cache.prefer_cheaper";
	} else if (steppingDown && latencyRelief && !quietTurnsMet(policy, state)) {
		rule = "latency_target_p95_ms_per_llm_call";
	}

	// Explicit cold-cache preference: rewrite the prefix on the cheapest allowed
	// model. Path floors and step-up already ran; this cannot go below the floor.
	if (
		policy.cold_cache.prefer_cheaper &&
		cacheCold &&
		state.current !== null &&
		state.activeSignalCount < policy.step_up.require_signal_count &&
		tierRank(policy, chosen.tier) > tierRank(policy, floorTier)
	) {
		const cheaper = cheapestInTier(policy, floorTier);
		if (cheaper.id !== chosen.id) {
			chosen = cheaper;
			effort = raiseEffort(policy, chosen, cheaper.defaultEffort);
			rule = "cold_cache.prefer_cheaper";
			accepted = false;
		}
	}

	if (chosen.id === stay.id && effort === stayEffort) {
		return {
			model: chosen,
			effort,
			rule: rule === "engine_accepted" ? "no_switch.same_model" : rule,
			acceptedEngineAdvice: accepted,
			floorApplied: Boolean(floor) && rule.startsWith("path_floor"),
			wantSubtask: Boolean(advice?.wantSubtask),
		};
	}

	return {
		model: chosen,
		effort,
		rule,
		acceptedEngineAdvice: accepted,
		floorApplied: rule.startsWith("path_floor"),
		wantSubtask: Boolean(advice?.wantSubtask),
	};
}
