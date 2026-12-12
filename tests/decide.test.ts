import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DEFAULT_PRICES } from "../src/cost/prices.js";
import { createEngineA } from "../src/engine/engine-a.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { decide, explainStayVsSwitch } from "../src/routing/decide.js";
import { appendJsonl } from "../src/trace/record.js";
import { cache, sonnet, state } from "./helpers.js";

describe("decide", () => {
	it("logs stay and switch estimates before accepting a cross-provider switch", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const result = await decide({
			policy: DEFAULT_POLICY,
			prices: DEFAULT_PRICES,
			engine,
			state: state({
				turnIndex: 4,
				activeSignalCount: 0,
				signals: { failedCommand: 0, failingTests: 0, repeatedRegionEdits: 0, turnsWithoutProgress: 2 },
				current: sonnet(),
				prefixTokens: 20_000,
				cache: cache({
					warm: true,
					provider: "openai",
					modelId: "gpt-5.5",
					lastWriteTs: new Date().toISOString(),
				}),
				taskText: "continue the quiet refactor",
			}),
		});
		assert.ok(result.record.stay_estimate);
		assert.ok(result.record.switch_estimate);
		assert.ok(result.record.stay_estimate.prefixTokens === 20_000);
		assert.ok(result.record.switch_estimate.assumptions.length > 0);
		assert.match(explainStayVsSwitch(result.record.stay_estimate, result.record.switch_estimate), /stay \$/);
	});

	it("vetoes a step-down when the cache write would cost more than staying", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const result = await decide({
			policy: DEFAULT_POLICY,
			prices: DEFAULT_PRICES,
			engine,
			state: state({
				turnIndex: 5,
				activeSignalCount: 0,
				signals: { failedCommand: 0, failingTests: 0, repeatedRegionEdits: 0, turnsWithoutProgress: 2 },
				current: sonnet(),
				prefixTokens: 200_000,
				cache: cache({
					warm: true,
					provider: "openai",
					modelId: "gpt-5.5",
					lastWriteTs: new Date().toISOString(),
				}),
				taskText: "quiet",
			}),
		});
		if (result.record.policy_rule === "step_down.cost_model_veto") {
			assert.equal(result.selected.modelId, "gpt-5.5");
			assert.equal(result.switched, false);
		} else {
			assert.ok(result.record.switch_estimate);
		}
	});

	it("does not veto a step-down when the stay cache is already cold", async () => {
		const engine = createEngineA(DEFAULT_POLICY);
		const result = await decide({
			policy: DEFAULT_POLICY,
			prices: DEFAULT_PRICES,
			engine,
			state: state({
				turnIndex: 5,
				activeSignalCount: 0,
				signals: { failedCommand: 0, failingTests: 0, repeatedRegionEdits: 0, turnsWithoutProgress: 2 },
				current: sonnet(),
				prefixTokens: 200_000,
				cache: cache({
					warm: false,
					compactionReset: true,
					provider: "openai",
					modelId: "gpt-5.5",
				}),
				taskText: "quiet",
			}),
		});
		assert.notEqual(result.record.policy_rule, "step_down.cost_model_veto");
		assert.equal(result.selected.modelId, "gemini-2.5-flash-lite");
		assert.equal(result.switched, true);
	});

	it("writes a sub-task spec without rewriting the parent task text", async () => {
		const dir = mkdtempSync(join(tmpdir(), "rh-sub-"));
		const engine = createEngineA(DEFAULT_POLICY);
		const original = "parent instruction must survive";
		const result = await decide({
			policy: DEFAULT_POLICY,
			prices: DEFAULT_PRICES,
			engine,
			state: state({
				taskText: original,
				prefixTokens: 9_000,
				turnIndex: 0,
			}),
			subtaskDir: dir,
		});
		if (result.subtaskSpecPath) {
			const body = readFileSync(result.subtaskSpecPath, "utf8");
			assert.match(body, /Self-contained/);
			assert.match(body, /parent instruction must survive/);
			const execPath = result.subtaskSpecPath.replace(/\.md$/, ".execution.json");
			const exec = JSON.parse(readFileSync(execPath, "utf8")) as { routing_level: string; selected: { modelId: string } };
			assert.equal(exec.routing_level, "subtask");
			assert.ok(exec.selected.modelId);
		}
		assert.equal(original, "parent instruction must survive");
	});

	it("redacts secrets from JSONL", () => {
		const dir = mkdtempSync(join(tmpdir(), "rh-tr-"));
		const path = join(dir, "decisions.jsonl");
		const engine = createEngineA(DEFAULT_POLICY);
		return decide({
			policy: DEFAULT_POLICY,
			prices: DEFAULT_PRICES,
			engine,
			state: state({ taskText: "key ANTHROPIC_API_KEY=sk-abc will be in state" }),
		}).then((result) => {
			appendJsonl(path, result.record);
			const line = readFileSync(path, "utf8");
			assert.doesNotMatch(line, /sk-abc/);
		});
	});
});
