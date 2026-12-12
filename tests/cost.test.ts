import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateCall, stayAndSwitch, stayCacheIsCold, whatSwitchLoses } from "../src/cost/estimator.js";
import { DEFAULT_PRICES, priceFor } from "../src/cost/prices.js";
import { cache, cheap, sonnet } from "./helpers.js";

const PREFIX = 60_000;

describe("stay vs switch", () => {
	it("treats a cross-provider switch as a cold cache write, not a warm read", () => {
		const warmOpenAI = cache({
			warm: true,
			provider: "openai",
			modelId: "gpt-5.5",
			prefixTokens: PREFIX,
			lastWriteTs: new Date().toISOString(),
			ttlSeconds: 1800,
		});
		const { stay, switchEstimate, switchPays } = stayAndSwitch(DEFAULT_PRICES, {
			target: cheap(),
			previous: sonnet(),
			prefixTokens: PREFIX,
			cache: warmOpenAI,
			newInputTokens: 800,
			expectedOutputTokens: 1500,
		});
		assert.ok(switchEstimate);
		assert.equal(stay.cacheWarm, true);
		assert.equal(switchEstimate.cacheWarm, false);
		assert.ok(switchEstimate.cacheWriteUsd > 0);
		assert.equal(stay.cacheWriteUsd, 0);
		assert.ok(stay.cachedInputUsd > 0);
		const strongPrice = priceFor(DEFAULT_PRICES, "openai", "gpt-5.5");
		const cheapPrice = priceFor(DEFAULT_PRICES, "google", "gemini-2.5-flash-lite");
		assert.equal(strongPrice.input / cheapPrice.input >= 3, true);
		assert.equal(strongPrice.output / cheapPrice.output >= 3, true);
		assert.ok(switchEstimate.assumptions.some((a) => /does not transfer/i.test(a)));
		assert.ok(typeof switchPays === "boolean");
	});

	it("treats compaction as a cache reset even on the same model", () => {
		const afterCompact = cache({
			warm: true,
			provider: "google",
			modelId: "gemini-2.5-flash-lite",
			compactionReset: true,
			lastWriteTs: new Date().toISOString(),
		});
		const est = estimateCall(DEFAULT_PRICES, {
			target: cheap(),
			previous: cheap(),
			prefixTokens: PREFIX,
			cache: afterCompact,
		});
		assert.equal(est.cacheWarm, false);
		assert.ok(est.cacheWriteUsd > 0);
		assert.ok(est.assumptions.some((a) => /compaction/i.test(a)));
	});

	it("does not treat an expired TTL as warm", () => {
		const stale = cache({
			warm: true,
			provider: "openai",
			modelId: "gpt-5.5",
			lastWriteTs: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
			ttlSeconds: 1800,
		});
		const est = estimateCall(DEFAULT_PRICES, {
			target: sonnet(),
			previous: sonnet(),
			prefixTokens: PREFIX,
			cache: stale,
			nowMs: Date.now(),
		});
		assert.equal(est.cacheWarm, false);
	});

	it("treats compaction, missing write, and expired TTL as a cold stay cache", () => {
		assert.equal(stayCacheIsCold(cache({ warm: false })), true);
		assert.equal(
			stayCacheIsCold(
				cache({
					warm: true,
					compactionReset: true,
					lastWriteTs: new Date().toISOString(),
					ttlSeconds: 1800,
				}),
			),
			true,
		);
		assert.equal(
			stayCacheIsCold(
				cache({
					warm: true,
					provider: "openai",
					modelId: "gpt-5.5",
					lastWriteTs: new Date().toISOString(),
					ttlSeconds: 1800,
				}),
			),
			false,
		);
	});

	it("names what a model switch loses", () => {
		const loses = whatSwitchLoses(sonnet(), cheap(), false);
		assert.ok(loses.some((l) => /prompt-cache/i.test(l)));
		assert.ok(loses.some((l) => /thinking blocks/i.test(l)));
	});
});
