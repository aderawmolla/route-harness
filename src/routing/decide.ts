import type {
	CacheAssumptions,
	CostEstimate,
	DecisionRecord,
	ModelRef,
	RouteAdvice,
	SessionState,
} from "../core/types.js";
import { stayAndSwitch, whatSwitchLoses } from "../cost/estimator.js";
import type { PriceTable } from "../cost/prices.js";
import type { RoutingEngine } from "../engine/interface.js";
import { applyPolicy } from "../policy/apply.js";
import type { Policy } from "../policy/types.js";
import { childStateFromSpec, writeSubtaskExecution, writeSubtaskSpec } from "./subtask.js";

export interface DecideInput {
	policy: Policy;
	prices: PriceTable;
	engine: RoutingEngine;
	state: SessionState;
	now?: string;
	subtaskDir?: string;
}

export interface DecideResult {
	selected: ModelRef;
	record: DecisionRecord;
	switched: boolean;
	subtaskSpecPath: string | null;
}

let seq = 0;

export async function decide(input: DecideInput): Promise<DecideResult> {
	const { policy, prices, engine, state } = input;
	const advice: RouteAdvice | null = await engine.advise(state);
	const applied = applyPolicy(policy, state, advice);
	const selected: ModelRef = {
		provider: applied.model.provider,
		modelId: applied.model.modelId,
		effort: applied.effort,
	};

	let rule = applied.rule;
	const estimates = stayAndSwitch(prices, {
		target: selected,
		previous: state.current,
		prefixTokens: state.prefixTokens,
		cache: state.cache,
	});

	const isStepDown =
		state.current !== null &&
		selected.provider === policy.allowed_models.find((m) => m.tier === "economy")?.provider &&
		selected.modelId === policy.allowed_models.find((m) => m.tier === "economy")?.modelId &&
		(state.current.provider !== selected.provider || state.current.modelId !== selected.modelId);

	if (
		isStepDown &&
		policy.step_down.cost_model_may_veto &&
		estimates.switchEstimate &&
		!estimates.switchPays &&
		estimates.stay.cacheWarm
	) {
		selected.provider = state.current!.provider;
		selected.modelId = state.current!.modelId;
		selected.effort = state.current!.effort;
		rule = "step_down.cost_model_veto";
	}

	const switched =
		state.current !== null &&
		(state.current.provider !== selected.provider ||
			state.current.modelId !== selected.modelId ||
			state.current.effort !== selected.effort);

	let subtaskSpecPath: string | null = null;
	let level: DecisionRecord["routing_level"] = "inter_call";
	if (
		policy.subtask.enabled &&
		applied.wantSubtask &&
		state.prefixTokens >= policy.subtask.min_prefix_tokens &&
		input.subtaskDir
	) {
		const spec = writeSubtaskSpec(state, input.subtaskDir);
		subtaskSpecPath = spec.path;
		level = "subtask";
		const child = childStateFromSpec(state, spec);
		child.engineId = engine.id;
		const childApplied = applyPolicy(policy, child, advice);
		const childSelected: ModelRef = {
			provider: childApplied.model.provider,
			modelId: childApplied.model.modelId,
			effort: childApplied.effort,
		};
		const childCost = stayAndSwitch(prices, {
			target: childSelected,
			previous: null,
			prefixTokens: child.prefixTokens,
			cache: child.cache,
		});
		writeSubtaskExecution(input.subtaskDir, spec, {
			parent_session_id: state.sessionId,
			parent_turn_index: state.turnIndex,
			spec_path: spec.path,
			routing_level: "subtask",
			context: "fresh: spec markdown only; parent messages and prompt-cache not copied",
			selected: childSelected,
			policy_rule: childApplied.rule,
			stay_estimate: childCost.stay,
			switch_estimate: childCost.switchEstimate,
			spawned_agent: false,
			note: "Child routing ran on a cold-cache snapshot. Harbor --print does not fork a second Pi process; set ROUTED_SUBTASK_SPAWN=1 for a host spawn.",
		});
	}

	const cache: CacheAssumptions = { ...state.cache };
	const finalEstimates = stayAndSwitch(prices, {
		target: selected,
		previous: state.current,
		prefixTokens: state.prefixTokens,
		cache,
	});

	const record: DecisionRecord = {
		ts: input.now ?? new Date().toISOString(),
		task_id: state.taskId,
		session_id: state.sessionId,
		decision_id: `d-${Date.now()}-${++seq}`,
		turn_index: state.turnIndex,
		routing_level: level,
		engine: { id: engine.id, input: structuredClone(state), output: advice },
		policy_rule: rule,
		accepted: applied.acceptedEngineAdvice && rule !== "step_down.cost_model_veto",
		stay_estimate: finalEstimates.stay,
		switch_estimate: finalEstimates.switchEstimate,
		cache,
		switch_loses: whatSwitchLoses(state.current, selected, cache.compactionReset),
		subtask_spec_path: subtaskSpecPath,
		selected,
		previous: state.current,
		signals: state.signals,
		usage_reported: null,
		task_outcome: "unknown",
		routing_enabled: state.routingEnabled,
		policy_version: policy.policy_version,
	};

	return { selected, record, switched, subtaskSpecPath };
}

export function attachUsage(record: DecisionRecord, usage: DecisionRecord["usage_reported"]): void {
	record.usage_reported = usage;
}

export function explainStayVsSwitch(stay: CostEstimate, sw: CostEstimate | null): string {
	if (!sw) return `stay $${stay.usd.toFixed(4)} (no switch)`;
	const delta = stay.usd - sw.usd;
	if (delta > 0) {
		return `switch pays: stay $${stay.usd.toFixed(4)} − switch $${sw.usd.toFixed(4)} = save $${delta.toFixed(4)}`;
	}
	return `switch costs extra $${(-delta).toFixed(4)} (stay $${stay.usd.toFixed(4)}, switch $${sw.usd.toFixed(4)})`;
}
