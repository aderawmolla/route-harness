import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateCall, stayAndSwitch, whatSwitchLoses } from "../src/cost/estimator.js";
import { DEFAULT_PRICES, priceFor } from "../src/cost/prices.js";
import { cache, luna, sonnet } from "./helpers.js";

const PREFIX = 60_000;

describe("stay vs switch", () => {
	it("treats a cross-provider switch as a cold cache write, not a warm read", () => {
		const warmAnthropic = cache({
			warm: true,
			provider: "anthropic",
			modelId: "claude-sonnet-5-5",
			prefixTokens: PREFIX,
			lastWriteTs: new Date().toISOString(),
			ttlSeconds: 300,
		});
		const { stay, switchEstimate, switchPays } = stayAndSwitch(DEFAULT_PRICES, {
			target: luna(),
			previous: sonnet(),
			prefixTokens: PREFIX,
			cache: warmAnthropic,
			newInputTokens: 800,
			expectedOutputTokens: 1500,
		});
		assert.ok(switchEstimate);
		assert.equal(stay.cacheWarm, true);
		assert.equal(switchEstimate.cacheWarm, false);
		assert.ok(switchEstimate.cacheWriteUsd > 0);
		assert.equal(stay.cacheWriteUsd, 0);
		assert.ok(stay.cachedInputUsd > 0);
		const sonnetPrice = priceFor(DEFAULT_PRICES, "anthropic", "claude-sonnet-5-5");
		const lunaPrice = priceFor(DEFAULT_PRICES, "openai", "gpt-6-luna");
		assert.equal(sonnetPrice.input / lunaPrice.input >= 3, true);
		// 60k prefix: stay reads at $0.10/MTok; switch writes at $0.125/MTok on Luna.
		// Plus output is much cheaper on Luna, so this particular switch still pays —
		// but only after paying the write. The point of the test is the cache key.
		assert.ok(switchEstimate.assumptions.some((a) => /does not transfer/i.test(a)));
		assert.ok(typeof switchPays === "boolean");
	});

	it("treats compaction as a cache reset even on the same model", () => {
		const afterCompact = cache({
			warm: true,
			provider: "anthropic",
			modelId: "claude-sonnet-5-5",
			compactionReset: true,
			lastWriteTs: new Date().toISOString(),
		});
		const est = estimateCall(DEFAULT_PRICES, {
			target: sonnet(),
			previous: sonnet(),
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
			provider: "anthropic",
			modelId: "claude-sonnet-5-5",
			lastWriteTs: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
			ttlSeconds: 300,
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

	it("names what a model switch loses", () => {
		const loses = whatSwitchLoses(sonnet(), luna(), false);
		assert.ok(loses.some((l) => /prompt-cache/i.test(l)));
		assert.ok(loses.some((l) => /thinking blocks/i.test(l)));
	});
});
