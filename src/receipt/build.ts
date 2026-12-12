import type { DecisionRecord, TaskReceipt } from "../core/types.js";
import { configACounterfactualUsd } from "../cost/estimator.js";
import type { PriceTable } from "../cost/prices.js";
import { strongestModel } from "../policy/apply.js";
import type { Policy } from "../policy/types.js";

export function buildReceipt(
	records: DecisionRecord[],
	policy: Policy,
	prices: PriceTable,
	outcome: TaskReceipt["outcome"] = "unknown",
): TaskReceipt {
	const modelMix: Record<string, number> = {};
	let switches = 0;
	let estimatedUsd = 0;
	let actualUsd = 0;
	let cacheRead = 0;
	let cacheWrite = 0;
	let uncached = 0;
	let output = 0;
	let engineId = "engine-a";

	for (const rec of records) {
		engineId = rec.engine.id;
		const key = `${rec.selected.provider}/${rec.selected.modelId}:${rec.selected.effort}`;
		modelMix[key] = (modelMix[key] ?? 0) + 1;
		if (
			rec.previous &&
			(rec.previous.provider !== rec.selected.provider || rec.previous.modelId !== rec.selected.modelId)
		) {
			switches += 1;
		}
		estimatedUsd += rec.switch_estimate?.usd ?? rec.stay_estimate.usd;
		if (rec.usage_reported) {
			actualUsd += rec.usage_reported.costUsd ?? 0;
			cacheRead += rec.usage_reported.cacheRead;
			cacheWrite += rec.usage_reported.cacheWrite;
			uncached += rec.usage_reported.input;
			output += rec.usage_reported.output;
		}
	}

	const strong = strongestModel(policy);
	const inputPlusWrite = uncached + cacheWrite;
	const counterfactual = records.length
		? configACounterfactualUsd(
				prices,
				{ provider: strong.provider, modelId: strong.modelId, effort: strong.defaultEffort },
				inputPlusWrite,
				output,
				cacheRead,
			)
		: null;

	const denom = cacheRead + uncached + cacheWrite;
	return {
		taskId: records[0]?.task_id ?? "unknown",
		outcome,
		modelMix,
		switches,
		estimatedUsd,
		actualUsd,
		cacheHitRate: denom === 0 ? 0 : cacheRead / denom,
		cachedInputTokens: cacheRead,
		uncachedInputTokens: uncached,
		outputTokens: output,
		configACounterfactualUsd: counterfactual,
		engineId,
		policyVersion: policy.policy_version,
	};
}

export function formatReceipt(receipt: TaskReceipt): string {
	const mix = Object.entries(receipt.modelMix)
		.map(([k, n]) => `${k}×${n}`)
		.join(", ");
	const delta = receipt.actualUsd - receipt.estimatedUsd;
	const drift =
		receipt.estimatedUsd === 0 && receipt.actualUsd === 0
			? "n/a (no billed usage yet)"
			: `actual − estimate = $${delta.toFixed(4)} (${delta >= 0 ? "actual higher" : "actual lower"})`;
	return [
		`routed-harness receipt  policy v${receipt.policyVersion}  engine ${receipt.engineId}`,
		`outcome ${receipt.outcome}  switches ${receipt.switches}`,
		`models: ${mix || "(none)"}`,
		`ESTIMATE (sum of stay-or-switch next-call USD, before the call): $${receipt.estimatedUsd.toFixed(4)}`,
		`ACTUAL (provider-reported usage on those calls): $${receipt.actualUsd.toFixed(4)}`,
		`drift: ${drift}`,
		`cache hit ${receipt.cacheHitRate.toFixed(3)}  cached ${receipt.cachedInputTokens}  uncached ${receipt.uncachedInputTokens}  output ${receipt.outputTokens}`,
		receipt.configACounterfactualUsd === null
			? "config A counterfactual ESTIMATE: n/a (no token mix yet)"
			: `config A counterfactual ESTIMATE (same cached/uncached/output tokens at strong-model list prices; not a Config A replay): $${receipt.configACounterfactualUsd.toFixed(4)}`,
		"turn off: /route off   or   ROUTED_HARNESS=off",
	].join("\n");
}
