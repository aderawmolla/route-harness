import type { RuntimeSignals } from "../core/types.js";

const TEST_RE = /\b(pytest|npm test|cargo test|go test|mvn test|gradle test|make test|unittest|nosetests|vitest|jest)\b/i;
const FAIL_RE = /\b(FAIL|FAILED|FAILURE|Error:|AssertionError|exit code [1-9])/i;

export function emptySignals(): RuntimeSignals {
	return {
		failedCommand: 0,
		failingTests: 0,
		repeatedRegionEdits: 0,
		turnsWithoutProgress: 0,
	};
}

export function activeSignalCount(signals: RuntimeSignals): number {
	let n = 0;
	if (signals.failedCommand > 0) n += 1;
	if (signals.failingTests > 0) n += 1;
	if (signals.repeatedRegionEdits > 0) n += 1;
	if (signals.turnsWithoutProgress > 0) n += 1;
	return n;
}

export class SignalCollector {
	signals: RuntimeSignals = emptySignals();
	private editCounts = new Map<string, number>();
	private lastProgressTurn = 0;
	private currentTurn = 0;
	private changedThisTurn = false;

	startTurn(turnIndex: number): void {
		this.currentTurn = turnIndex;
		this.changedThisTurn = false;
	}

	endTurn(): RuntimeSignals {
		if (!this.changedThisTurn && this.currentTurn - this.lastProgressTurn >= 1 && this.currentTurn > 0) {
			this.signals.turnsWithoutProgress += 1;
		} else if (this.changedThisTurn) {
			this.signals.turnsWithoutProgress = 0;
			this.lastProgressTurn = this.currentTurn;
		}
		return { ...this.signals };
	}

	observeTool(toolName: string, path: string | undefined, isError: boolean, output: string): void {
		const name = toolName.toLowerCase();
		if (isError && (name === "bash" || name === "command" || name.includes("shell"))) {
			this.signals.failedCommand += 1;
		}
		if (isError && TEST_RE.test(output + " " + (path ?? ""))) {
			this.signals.failingTests += 1;
		} else if (!isError && (name === "bash" || name === "command") && TEST_RE.test(output) && FAIL_RE.test(output)) {
			this.signals.failingTests += 1;
		}
		if (path && (name === "edit" || name === "write" || name === "apply_patch")) {
			this.changedThisTurn = true;
			const n = (this.editCounts.get(path) ?? 0) + 1;
			this.editCounts.set(path, n);
			if (n >= 3) this.signals.repeatedRegionEdits += 1;
		}
		if (!isError && TEST_RE.test(output) && !FAIL_RE.test(output) && /pass/i.test(output)) {
			this.signals.failingTests = 0;
			this.signals.failedCommand = Math.max(0, this.signals.failedCommand - 1);
		}
	}

	quiet(): boolean {
		return activeSignalCount(this.signals) === 0;
	}
}
