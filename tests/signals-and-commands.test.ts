import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeStatusText } from "../src/commands/route.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { SignalCollector } from "../src/signals/collector.js";
import { luna } from "./helpers.js";

describe("signals", () => {
	it("counts failed commands, failing tests, and repeated edits", () => {
		const c = new SignalCollector();
		c.startTurn(1);
		c.observeTool("bash", undefined, true, "exit code 1");
		c.observeTool("bash", undefined, false, "pytest\nFAILED test_foo.py");
		c.observeTool("edit", "src/foo.py", false, "ok");
		c.observeTool("edit", "src/foo.py", false, "ok");
		c.observeTool("edit", "src/foo.py", false, "ok");
		const s = c.endTurn();
		assert.ok(s.failedCommand >= 1);
		assert.ok(s.failingTests >= 1);
		assert.ok(s.repeatedRegionEdits >= 1);
	});
});

describe("/route", () => {
	it("describes on/off, engine, policy, and how to pin", () => {
		const text = routeStatusText({
			enabled: true,
			engineId: "engine-a",
			policyVersion: DEFAULT_POLICY.policy_version,
			current: luna(),
			pinned: null,
			recent: [],
			receipt: null,
		});
		assert.match(text, /routing: on/);
		assert.match(text, /engine-a/);
		assert.match(text, /\/route off/);
		assert.match(text, /google\/gemini-2.5-flash-lite/);
	});

	it("shows pinned state when routing is off", () => {
		const text = routeStatusText({
			enabled: false,
			engineId: "engine-a",
			policyVersion: 2,
			current: luna(),
			pinned: luna(),
			recent: [],
			receipt: null,
		});
		assert.match(text, /routing: off \(pinned\)/);
		assert.match(text, /pin: google\/gemini-2.5-flash-lite/);
	});
});
