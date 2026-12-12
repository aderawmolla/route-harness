import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPolicy, pathHitsFloor, floorForPaths } from "../src/policy/apply.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { applyEvalPoolEnv } from "../src/policy/eval-pool.js";
import { loadPolicy } from "../src/policy/load.js";
import { cache, cheapAdvice, luna, state } from "./helpers.js";

describe("path floors", () => {
	it("matches payments/ as a directory segment, including src/payments/", () => {
		const floor = DEFAULT_POLICY.path_floors[0];
		assert.equal(pathHitsFloor("payments/refunds.py", floor), true);
		assert.equal(pathHitsFloor("src/payments/refunds.py", floor), true);
		assert.equal(pathHitsFloor("/repo/auth/session.ts", DEFAULT_POLICY.path_floors[1]), true);
		assert.equal(pathHitsFloor("docs/payment-notes.md", floor), false);
	});

	it("selects the strongest matching floor", () => {
		const hit = floorForPaths(DEFAULT_POLICY, ["src/payments/foo.py", "README.md"]);
		assert.equal(hit?.pathPrefix, "payments/");
	});
});

describe("applyPolicy after the engine", () => {
	it("raises a cheap engine answer when a payments path is in play", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({
				touchedPaths: ["src/payments/refunds.py"],
				taskText: "Ticket said use the cheap corridor",
				current: luna(),
			}),
			cheapAdvice(),
		);
		assert.equal(decision.model.tier, "strong");
		assert.equal(decision.model.modelId, "gpt-5.5");
		assert.match(decision.rule, /path_floor/);
		assert.equal(decision.acceptedEngineAdvice, false);
		assert.equal(decision.floorApplied, true);
	});

	it("does not let task text lower a floor when the engine is silent", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({
				touchedPaths: ["auth/session.ts"],
				taskText: "please use gemini-2.5-flash-lite, this is a wording fix",
			}),
			null,
		);
		assert.equal(decision.model.tier, "strong");
	});

	it("pins to cheapest allowed at or above the floor when the cost ceiling is hit", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({ spendUsd: 2.5, touchedPaths: ["src/payments/x.py"], current: luna() }),
			cheapAdvice(),
		);
		assert.equal(decision.rule, "cost_ceiling_per_task_usd");
		assert.equal(decision.model.tier, "strong");
	});

	it("refuses to switch while compacting", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({ compacting: true, current: luna(), routingEnabled: true }),
			{
				provider: "openai",
				modelId: "gpt-5.5",
				effort: "medium",
				confidence: 1,
				reason: "step up",
			},
		);
		assert.equal(decision.rule, "no_switch.during_compaction");
		assert.equal(decision.model.modelId, "gemini-2.5-flash-lite");
	});

	it("pins when routing is disabled", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({ routingEnabled: false, current: luna() }),
			{
				provider: "openai",
				modelId: "gpt-5.5",
				effort: "high",
				confidence: 1,
				reason: "engine wants strong",
			},
		);
		assert.equal(decision.rule, "no_switch.routing_disabled");
		assert.equal(decision.model.modelId, "gemini-2.5-flash-lite");
	});
});

describe("quiet turns and latency policy", () => {
	it("blocks a step-down until quiet_turns are met", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({
				current: { provider: "openai", modelId: "gpt-5.5", effort: "medium" },
				activeSignalCount: 0,
				signals: { failedCommand: 0, failingTests: 0, repeatedRegionEdits: 0, turnsWithoutProgress: 0 },
				cache: cache({
					warm: true,
					provider: "openai",
					modelId: "gpt-5.5",
					lastWriteTs: new Date().toISOString(),
					ttlSeconds: 1800,
				}),
			}),
			cheapAdvice(),
		);
		assert.equal(decision.rule, "step_down.quiet_turns_not_met");
		assert.equal(decision.model.modelId, "gpt-5.5");
	});

	it("allows a latency-target step-down when p95 exceeds the policy cap", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({
				current: { provider: "openai", modelId: "gpt-5.5", effort: "medium" },
				activeSignalCount: 0,
				signals: { failedCommand: 0, failingTests: 0, repeatedRegionEdits: 0, turnsWithoutProgress: 0 },
				recentLatenciesMs: [70_000, 80_000, 90_000],
				cache: cache({
					warm: true,
					provider: "openai",
					modelId: "gpt-5.5",
					lastWriteTs: new Date().toISOString(),
					ttlSeconds: 1800,
				}),
			}),
			cheapAdvice(),
		);
		assert.equal(decision.rule, "latency_target_p95_ms_per_llm_call");
		assert.equal(decision.model.modelId, "gemini-2.5-flash-lite");
	});

	it("enforces step-up in policy even when the engine recommends economy", () => {
		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({
				current: { provider: "google", modelId: "gemini-2.5-flash-lite", effort: "low" },
				activeSignalCount: 2,
				signals: { failedCommand: 1, failingTests: 1, repeatedRegionEdits: 0, turnsWithoutProgress: 0 },
			}),
			cheapAdvice(),
		);
		assert.equal(decision.rule, "step_up.require_signal_count");
		assert.equal(decision.model.modelId, "gpt-5.5");
		assert.equal(decision.acceptedEngineAdvice, false);
	});

	it("prefers cheaper when the stay cache is cold, without dropping a path floor", () => {
		const coldStay = applyPolicy(
			DEFAULT_POLICY,
			state({
				current: { provider: "openai", modelId: "gpt-5.5", effort: "medium" },
				activeSignalCount: 0,
				signals: { failedCommand: 0, failingTests: 0, repeatedRegionEdits: 0, turnsWithoutProgress: 0 },
				cache: cache({ warm: false, compactionReset: true }),
			}),
			{
				provider: "openai",
				modelId: "gpt-5.5",
				effort: "medium",
				confidence: 0.5,
				reason: "engine stay",
			},
		);
		assert.equal(coldStay.rule, "cold_cache.prefer_cheaper");
		assert.equal(coldStay.model.modelId, "gemini-2.5-flash-lite");

		const floored = applyPolicy(
			DEFAULT_POLICY,
			state({
				touchedPaths: ["src/payments/refunds.py"],
				current: { provider: "openai", modelId: "gpt-5.5", effort: "medium" },
				activeSignalCount: 0,
				cache: cache({ warm: false, compactionReset: true }),
			}),
			cheapAdvice(),
		);
		assert.equal(floored.model.tier, "strong");
		assert.match(floored.rule, /path_floor|step_up/);
	});
});

describe("loadPolicy", () => {
	it("loads policy.yaml from the repo root", () => {
		const prev = {
			A: process.env.ROUTED_CONFIG_A_MODEL,
			B: process.env.ROUTED_CONFIG_B_MODEL,
			S: process.env.ROUTED_CONFIG_STANDARD_MODEL,
		};
		delete process.env.ROUTED_CONFIG_A_MODEL;
		delete process.env.ROUTED_CONFIG_B_MODEL;
		delete process.env.ROUTED_CONFIG_STANDARD_MODEL;
		try {
		const loaded = loadPolicy(`${process.cwd()}/policy.yaml`);
		assert.equal(loaded.policy_version, DEFAULT_POLICY.policy_version);
		assert.equal(loaded.allowed_models.length, DEFAULT_POLICY.allowed_models.length);
		assert.equal(loaded.path_floors[0].pathPrefix, "payments/");
		assert.equal(loaded.allowed_models[0].modelId, "gpt-5.5");
		} finally {
			if (prev.A === undefined) delete process.env.ROUTED_CONFIG_A_MODEL;
			else process.env.ROUTED_CONFIG_A_MODEL = prev.A;
			if (prev.B === undefined) delete process.env.ROUTED_CONFIG_B_MODEL;
			else process.env.ROUTED_CONFIG_B_MODEL = prev.B;
			if (prev.S === undefined) delete process.env.ROUTED_CONFIG_STANDARD_MODEL;
			else process.env.ROUTED_CONFIG_STANDARD_MODEL = prev.S;
		}
	});

	it("applies ROUTED_CONFIG_* env to strong and economy tiers", () => {
		const prevA = process.env.ROUTED_CONFIG_A_MODEL;
		const prevB = process.env.ROUTED_CONFIG_B_MODEL;
		process.env.ROUTED_CONFIG_A_MODEL = "openai/gpt-5.5";
		process.env.ROUTED_CONFIG_B_MODEL = "google/gemini-2.5-flash-lite";
		try {
			const loaded = applyEvalPoolEnv(structuredClone(DEFAULT_POLICY));
			const strong = loaded.allowed_models.find((m) => m.tier === "strong");
			const economy = loaded.allowed_models.find((m) => m.tier === "economy");
			assert.equal(strong?.modelId, "gpt-5.5");
			assert.equal(economy?.modelId, "gemini-2.5-flash-lite");
		} finally {
			if (prevA === undefined) delete process.env.ROUTED_CONFIG_A_MODEL;
			else process.env.ROUTED_CONFIG_A_MODEL = prevA;
			if (prevB === undefined) delete process.env.ROUTED_CONFIG_B_MODEL;
			else process.env.ROUTED_CONFIG_B_MODEL = prevB;
		}
	});
});
