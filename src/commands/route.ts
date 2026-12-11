import type { DecisionRecord, ModelRef } from "../core/types.js";
import { explainStayVsSwitch } from "../routing/decide.js";
import { formatReceipt } from "../receipt/build.js";
import type { TaskReceipt } from "../core/types.js";

export function routeStatusText(opts: {
	enabled: boolean;
	engineId: string;
	policyVersion: number;
	current: ModelRef | null;
	pinned: ModelRef | null;
	recent: DecisionRecord[];
	receipt: TaskReceipt | null;
}): string {
	const cur = opts.current
		? `${opts.current.provider}/${opts.current.modelId} effort=${opts.current.effort}`
		: "(none yet)";
	const pin = opts.pinned
		? `${opts.pinned.provider}/${opts.pinned.modelId} effort=${opts.pinned.effort}`
		: "not pinned";
	const lines = [
		`routing: ${opts.enabled ? "on" : "off (pinned)"}`,
		`engine: ${opts.engineId}   policy v${opts.policyVersion}`,
		`current physical model: ${cur}`,
		`pin: ${pin}`,
		`virtual selection: routed/best (Pi registerVirtualModel; takes effect on the next LLM call)`,
		"",
		"recent decisions:",
	];
	for (const rec of opts.recent.slice(-5)) {
		lines.push(
			`- t${rec.turn_index} ${rec.selected.provider}/${rec.selected.modelId}  rule=${rec.policy_rule}  ${explainStayVsSwitch(rec.stay_estimate, rec.switch_estimate)}`,
		);
	}
	if (opts.receipt) {
		lines.push("", formatReceipt(opts.receipt));
	}
	lines.push("", "/route off  pin the current physical model and skip the engine", "/route on   re-enable routed/best");
	return lines.join("\n");
}
