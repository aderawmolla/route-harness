import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPolicy } from "../src/policy/apply.js";
import { DEFAULT_POLICY } from "../src/policy/defaults.js";
import { RouterSession } from "../src/session.js";
import { luna, sonnet, state } from "./helpers.js";

/**
 * /route off is not a boolean demo: after it fires, applyPolicy must keep the
 * pinned model even when the engine asks for another. Pi wiring calls setModel
 * onto that physical model so route() on the virtual model is not consulted.
 */
describe("/route off pins the physical model", () => {
	it("subsequent policy decisions stay on the pinned model", () => {
		const session = new RouterSession();
		session.routingEnabled = true;
		session.current = luna();
		session.routingEnabled = false;
		session.pinned = { ...session.current };

		const decision = applyPolicy(
			DEFAULT_POLICY,
			state({
				routingEnabled: session.routingEnabled,
				current: session.current,
			}),
			{
				provider: sonnet().provider,
				modelId: sonnet().modelId,
				effort: "high",
				confidence: 1,
				reason: "engine wants to jump",
			},
		);
		assert.equal(decision.rule, "no_switch.routing_disabled");
		assert.equal(decision.model.modelId, "gpt-6-luna");
	});
});
