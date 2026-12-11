import type { RouteAdvice, SessionState } from "../core/types.js";
import { cheapestModel, floorForPaths, strongestModel, modelsInTier } from "../policy/apply.js";
import type { Policy } from "../policy/types.js";
import type { RoutingEngine } from "./interface.js";

const HARD_HINT =
	/\b(race|deadlock|authn|oauth|jwt|payment|refund|pci|crypto|concurrency|distributed|security|exploit)\b/i;
const SIMPLE_HINT = /\b(typo|rename|comment|docs?|readme|lint|format|whitespace)\b/i;

/**
 * Deterministic rule engine. No LLM. Output is advice only.
 *
 * Rules (in order of intent, all still subject to policy after this function):
 * 1. Sensitive-path hint: if we already touched payments/ or auth/, recommend strong.
 * 2. Step-up: two or more live signals → one tier above current (or strong if already standard).
 * 3. First-turn complexity: hard keywords → strong; otherwise economy.
 * 4. Step-down: signals quiet and we are above economy → cheapest. Cost veto happens in policy/decide, not here.
 */
export function createEngineA(policy: Policy): RoutingEngine {
	return {
		id: "engine-a",
		advise(state: SessionState): RouteAdvice | null {
			const floor = floorForPaths(policy, state.touchedPaths);
			if (floor) {
				const strong = strongestModel(policy);
				return {
					provider: strong.provider,
					modelId: strong.modelId,
					effort: strong.defaultEffort,
					confidence: 0.9,
					reason: `engine-a: path floor hint ${floor.pathPrefix} → ${strong.id}`,
				};
			}

			if (state.activeSignalCount >= policy.step_up.require_signal_count) {
				const strong = strongestModel(policy);
				return {
					provider: strong.provider,
					modelId: strong.modelId,
					effort: "high",
					confidence: 0.85,
					reason: `engine-a: step_up (${state.activeSignalCount} signals ≥ ${policy.step_up.require_signal_count})`,
				};
			}

			const cheap = cheapestModel(policy);
			const standard = modelsInTier(policy, "standard")[0] ?? cheap;

			if (state.turnIndex <= 0) {
				if (HARD_HINT.test(state.taskText)) {
					const strong = strongestModel(policy);
					return {
						provider: strong.provider,
						modelId: strong.modelId,
						effort: strong.defaultEffort,
						confidence: 0.7,
						reason: "engine-a: first-turn hard-keyword hint",
					};
				}
				if (SIMPLE_HINT.test(state.taskText)) {
					return {
						provider: cheap.provider,
						modelId: cheap.modelId,
						effort: cheap.defaultEffort,
						confidence: 0.75,
						reason: "engine-a: first-turn simple-keyword hint",
					};
				}
				return {
					provider: cheap.provider,
					modelId: cheap.modelId,
					effort: cheap.defaultEffort,
					confidence: 0.55,
					reason: "engine-a: first-turn default economy",
					wantSubtask: state.prefixTokens >= policy.subtask.min_prefix_tokens,
				};
			}

			if (
				state.activeSignalCount === 0 &&
				state.current &&
				(state.current.provider !== cheap.provider || state.current.modelId !== cheap.modelId)
			) {
				return {
					provider: cheap.provider,
					modelId: cheap.modelId,
					effort: cheap.defaultEffort,
					confidence: 0.6,
					reason: "engine-a: step_down quiet-signals recommend economy",
					wantSubtask: state.prefixTokens >= policy.subtask.min_prefix_tokens,
				};
			}

			if (state.current) {
				return {
					provider: state.current.provider,
					modelId: state.current.modelId,
					effort: state.current.effort,
					confidence: 0.5,
					reason: "engine-a: stay; no step-up or step-down rule fired",
				};
			}

			return {
				provider: standard.provider,
				modelId: standard.modelId,
				effort: standard.defaultEffort,
				confidence: 0.5,
				reason: "engine-a: fallback standard",
			};
		},
	};
}
