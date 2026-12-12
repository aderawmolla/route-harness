import type { CacheAssumptions, CostEstimate, ModelRef } from "../core/types.js";
import { perToken, type ModelPrice, type PriceTable, priceFor } from "./prices.js";

export const DEFAULT_NEW_INPUT_TOKENS = 800;
export const DEFAULT_OUTPUT_TOKENS = 1_500;

export interface EstimateInput {
	target: ModelRef;
	previous: ModelRef | null;
	prefixTokens: number;
	cache: CacheAssumptions;
	newInputTokens?: number;
	expectedOutputTokens?: number;
	nowMs?: number;
}

function cacheStillWarm(cache: CacheAssumptions, nowMs: number, ttlSeconds: number): boolean {
	if (!cache.warm || cache.compactionReset) return false;
	if (!cache.lastWriteTs) return cache.warm;
	const age = nowMs - Date.parse(cache.lastWriteTs);
	return Number.isFinite(age) && age >= 0 && age < ttlSeconds * 1000;
}

/** True when stay cannot assume a cheap cache-read (never written, TTL, compaction). */
export function stayCacheIsCold(cache: CacheAssumptions, nowMs = Date.now()): boolean {
	return !cacheStillWarm(cache, nowMs, cache.ttlSeconds ?? 0);
}

/**
 * Stay vs switch. Cache is never assumed to transfer across providers or model ids.
 * Compaction is a cache reset. Effort-only change on the same model is treated as stay
 * for cache (we do not claim it is free; we log that assumption).
 */
export function estimateCall(prices: PriceTable, input: EstimateInput): CostEstimate {
	const nowMs = input.nowMs ?? Date.now();
	const price = priceFor(prices, input.target.provider, input.target.modelId);
	const newInput = input.newInputTokens ?? DEFAULT_NEW_INPUT_TOKENS;
	const output = input.expectedOutputTokens ?? DEFAULT_OUTPUT_TOKENS;
	const prefix = Math.max(0, input.prefixTokens);

	const sameModel =
		input.previous !== null &&
		input.previous.provider === input.target.provider &&
		input.previous.modelId === input.target.modelId;

	const warm =
		sameModel &&
		input.cache.provider === input.target.provider &&
		input.cache.modelId === input.target.modelId &&
		cacheStillWarm(input.cache, nowMs, price.cache_ttl_seconds);

	return costFromParts(price, prefix, newInput, output, warm, [
		warm
			? `same-model cache hit assumed for ${prefix} prefix tokens at ${price.cache_read}/MTok`
			: sameModel
				? "same model but cache cold (TTL, compaction, or never written)"
				: "switch: cache does not transfer across provider or model id",
		input.cache.compactionReset ? "compaction reset: prefix treated as uncached" : "no compaction since last warm write",
		`expected output ${output} tokens at ${price.output}/MTok`,
		`new uncached input ${newInput} tokens at ${price.input}/MTok`,
	]);
}

export function costFromParts(
	price: ModelPrice,
	prefix: number,
	newInput: number,
	output: number,
	warm: boolean,
	assumptions: string[],
): CostEstimate {
	const cachedInputUsd = warm ? prefix * perToken(price.cache_read) : 0;
	const cacheWriteUsd = warm ? 0 : prefix * perToken(price.cache_write_5m);
	const uncachedInputUsd = newInput * perToken(price.input) + (warm ? 0 : 0);
	const outputUsd = output * perToken(price.output);
	const usd = cachedInputUsd + cacheWriteUsd + uncachedInputUsd + outputUsd;
	return {
		usd,
		prefixTokens: prefix,
		newInputTokens: newInput,
		expectedOutputTokens: output,
		cachedInputUsd,
		uncachedInputUsd,
		cacheWriteUsd,
		outputUsd,
		cacheWarm: warm,
		assumptions,
	};
}

export function stayAndSwitch(
	prices: PriceTable,
	input: EstimateInput,
): { stay: CostEstimate; switchEstimate: CostEstimate | null; switchPays: boolean } {
	if (!input.previous) {
		const stay = estimateCall(prices, input);
		return { stay, switchEstimate: null, switchPays: false };
	}
	const stay = estimateCall(prices, {
		...input,
		target: input.previous,
	});
	const same =
		input.previous.provider === input.target.provider &&
		input.previous.modelId === input.target.modelId &&
		input.previous.effort === input.target.effort;
	if (same) return { stay, switchEstimate: null, switchPays: false };
	const switchEstimate = estimateCall(prices, input);
	return { stay, switchEstimate, switchPays: switchEstimate.usd < stay.usd };
}

export function whatSwitchLoses(previous: ModelRef | null, next: ModelRef, compactionReset: boolean): string[] {
	const loses: string[] = [];
	if (!previous) return ["first call: nothing to lose"];
	const modelChange = previous.provider !== next.provider || previous.modelId !== next.modelId;
	if (modelChange) {
		loses.push("prompt-cache for the previous provider/model (prefix must be rewritten at cache-write price)");
		loses.push("prior model's thinking blocks (Pi 1.8.0 drops them on a model switch; they are not sent as text)");
		if (previous.provider !== next.provider) {
			loses.push("any in-flight provider request snapshot still using the old provider until the current run settles");
		}
	}
	if (previous.effort !== next.effort && !modelChange) {
		loses.push("effort-only change: cache reuse is not assumed free; we keep the same-model cache key but do not claim a hit");
	}
	if (compactionReset) {
		loses.push("compaction already rebuilt the prefix from a summary; cache writes were disabled on the summary request");
	}
	return loses;
}

export function configACounterfactualUsd(
	prices: PriceTable,
	strong: ModelRef,
	uncachedInput: number,
	output: number,
	cachedInput: number,
): number {
	const price = priceFor(prices, strong.provider, strong.modelId);
	return (
		cachedInput * perToken(price.cache_read) +
		uncachedInput * perToken(price.input) +
		output * perToken(price.output)
	);
}
