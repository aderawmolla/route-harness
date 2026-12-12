import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { exceedsLatencyTarget, p95LatencyMs } from "../src/cost/latency.js";
import { DEFAULT_PRICES } from "../src/cost/prices.js";
import { createEngineA } from "../src/engine/engine-a.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { buildReceipt, formatReceipt } from "../src/receipt/build.js";
import { emptySignals } from "../src/signals/collector.js";
import { decide } from "../src/routing/decide.js";
import { cheap, sonnet, state } from "./helpers.js";

describe("p95 latency", () => {
	it("returns null on empty samples", () => {
		assert.equal(p95LatencyMs([]), null);
		assert.equal(exceedsLatencyTarget([], 60_000), false);
	});

	it("flags samples above the policy target", () => {
		assert.equal(exceedsLatencyTarget([70_000, 80_000, 90_000], 60_000), true);
		assert.equal(exceedsLatencyTarget([10, 20, 30], 60_000), false);
	});
});

describe("engine-a latency advice", () => {
	it("recommends economy when p95 exceeds the target even without quiet_turns", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const advice = await engine.advise(
			state({
				turnIndex: 4,
				current: sonnet(),
				activeSignalCount: 0,
				signals: emptySignals(),
				recentLatenciesMs: [90_000, 91_000, 92_000],
				taskText: "continue",
			}),
		);
		assert.ok(advice);
		assert.equal(advice.modelId, cheap().modelId);
		assert.match(advice.reason, /latency_target_p95/);
	});
});

describe("receipt labels", () => {
	it("labels estimate vs actual and the config-A counterfactual as an estimate", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const result = await decide({
			policy: DEFAULT_POLICY,
			prices: DEFAULT_PRICES,
			engine,
			state: state({ taskText: "fix a typo" }),
		});
		result.record.usage_reported = {
			input: 100,
			output: 20,
			cacheRead: 0,
			cacheWrite: 0,
			costUsd: 0.01,
			latencyMs: 1200,
		};
		const receipt = buildReceipt([result.record], DEFAULT_POLICY, DEFAULT_PRICES, "unknown");
		const text = formatReceipt(receipt);
		assert.match(text, /ESTIMATE \(sum of stay-or-switch/);
		assert.match(text, /ACTUAL \(provider-reported/);
		assert.match(text, /drift:/);
		assert.match(text, /config A counterfactual ESTIMATE/);
	});
});
