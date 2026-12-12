import type { AllowedModel, Policy } from "./types.js";
import type { ReasoningEffort, TierName } from "../core/types.js";

/** Parse Pi model refs: `provider/modelId`. */
export function parsePiModelRef(ref: string): { id: string; provider: string; modelId: string } {
	const trimmed = ref.trim();
	const slash = trimmed.indexOf("/");
	if (slash <= 0 || slash === trimmed.length - 1) {
		throw new Error(`Invalid model ref "${ref}"; expected provider/modelId`);
	}
	const provider = trimmed.slice(0, slash);
	const modelId = trimmed.slice(slash + 1);
	return { id: trimmed, provider, modelId };
}

function modelFromEnv(
	ref: string,
	tier: TierName,
	defaultEffort: ReasoningEffort,
): AllowedModel {
	const { id, provider, modelId } = parsePiModelRef(ref);
	return { id, provider, modelId, tier, defaultEffort };
}

/**
 * Harbor A/B use ROUTED_CONFIG_A_MODEL and ROUTED_CONFIG_B_MODEL (run_config.py).
 * The plugin applies the same vars so Best routes to the same strong/economy pair.
 */
export function applyEvalPoolEnv(policy: Policy): Policy {
	const strongRef = process.env.ROUTED_CONFIG_A_MODEL?.trim();
	const economyRef = process.env.ROUTED_CONFIG_B_MODEL?.trim();
	const standardRef = process.env.ROUTED_CONFIG_STANDARD_MODEL?.trim();
	if (!strongRef && !economyRef && !standardRef) return policy;

	const next = structuredClone(policy);
	const pick = (tier: TierName) => next.allowed_models.find((m) => m.tier === tier);

	const strong = strongRef
		? modelFromEnv(strongRef, "strong", "medium")
		: pick("strong");
	const economy = economyRef
		? modelFromEnv(economyRef, "economy", "low")
		: pick("economy");
	const standard = standardRef
		? modelFromEnv(standardRef, "standard", "low")
		: pick("standard");

	if (!strong || !economy || !standard) {
		throw new Error("Policy must define strong, standard, and economy after eval-pool env apply");
	}
	next.allowed_models = [strong, standard, economy];
	return next;
}