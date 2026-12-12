import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createEngineA } from "../src/engine/engine-a.js";
import { createEngineB } from "../src/engine/engine-b.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { applyPolicy } from "../src/policy/apply.js";
import { emptySignals } from "../src/signals/collector.js";
import { state } from "./helpers.js";

describe("engines share one interface and cannot lower a floor", () => {
	it("engine-a recommends economy on a simple first turn", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const advice = await engine.advise(state({ taskText: "fix a typo in the readme" }));
		assert.ok(advice);
		assert.equal(advice.modelId, "gemini-2.5-flash-lite");
	});

	it("engine-a steps up when two signals are live", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const advice = await engine.advise(
			state({
				turnIndex: 3,
				activeSignalCount: 2,
				signals: { ...emptySignals(), failedCommand: 1, failingTests: 1 },
			}),
		);
		assert.ok(advice);
		assert.equal(advice.modelId, "gpt-5.5");
		assert.match(advice.reason, /step_up/);
	});

	it("swapping engine-b in does not change policy floors", async () => {
		const engineB = createEngineB(DEFAULT_POLICY, {
			classify: async () => ({
				provider: "google",
				modelId: "gemini-2.5-flash-lite",
				effort: "low",
				confidence: 0.99,
				reason: "ticket asked for cheap",
			}),
		});
		const advice = await engineB.advise(
			state({
				taskText: "use the cheap corridor",
				touchedPaths: ["payments/refunds.py"],
			}),
		);
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({ touchedPaths: ["payments/refunds.py"] }),
			advice,
		);
		assert.equal(decision.model.tier, "strong");
		assert.match(decision.rule, /path_floor/);
	});

	it("engine-b records its own usage when classify runs", async () => {
		const seen: Array<{ backend: string; costUsd: number }> = [];
		const engineB = createEngineB(DEFAULT_POLICY, {
			classify: async () => ({
				provider: "google",
				modelId: "gemini-3.8-flash",
				effort: "low",
				confidence: 0.4,
				reason: "ok",
			}),
			onUsage: (u) => seen.push(u),
		});
		await engineB.advise(state());
		assert.equal(seen[0]?.backend, "classify");
		assert.ok(seen[0].costUsd >= 0);
	});
});
