import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { DEFAULT_POLICY } from "./defaults.js";
import { applyEvalPoolEnv } from "./eval-pool.js";
import type { Policy } from "./types.js";

function isPolicy(value: unknown): value is Policy {
	if (!value || typeof value !== "object") return false;
	const v = value as Policy;
	return (
		typeof v.policy_version === "number" &&
		Array.isArray(v.allowed_models) &&
		v.allowed_models.length >= 2 &&
		typeof v.cost_ceiling_per_task_usd === "number" &&
		Array.isArray(v.path_floors)
	);
}

/** Load policy.yaml (or JSON). Unknown files fall back to DEFAULT_POLICY. */
export function loadPolicy(explicitPath?: string): Policy {
	const path =
		explicitPath ??
		process.env.ROUTED_HARNESS_POLICY ??
		resolve(process.cwd(), "policy.yaml");
	if (!existsSync(path)) return applyEvalPoolEnv(structuredClone(DEFAULT_POLICY));
	const raw = readFileSync(path, "utf8");
	const parsed: unknown = path.endsWith(".json") ? JSON.parse(raw) : parseYaml(raw);
	if (!isPolicy(parsed)) {
		throw new Error(`Policy at ${path} failed validation`);
	}
	const loaded = parsed as Policy;
	const merged: Policy = {
		...DEFAULT_POLICY,
		...loaded,
		step_up: { ...DEFAULT_POLICY.step_up, ...loaded.step_up },
		step_down: { ...DEFAULT_POLICY.step_down, ...loaded.step_down },
		cold_cache: { ...DEFAULT_POLICY.cold_cache, ...loaded.cold_cache },
		subtask: { ...DEFAULT_POLICY.subtask, ...loaded.subtask },
		tiers: { ...DEFAULT_POLICY.tiers, ...loaded.tiers },
	};
	return applyEvalPoolEnv(merged);
}
