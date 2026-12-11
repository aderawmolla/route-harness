import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SessionState } from "../core/types.js";

export interface SubtaskSpec {
	id: string;
	path: string;
	markdown: string;
}

/**
 * Fresh-context sub-task: write a self-contained spec. Do not rewrite the parent transcript.
 * The parent session keeps its messages. A later Harbor/interactive fork can start from this file.
 */
export function writeSubtaskSpec(state: SessionState, destDir: string): SubtaskSpec {
	const id = `subtask-${state.sessionId}-${state.turnIndex}`;
	mkdirSync(destDir, { recursive: true });
	const path = join(destDir, `${id}.md`);
	const markdown = [
		`# Sub-task ${id}`,
		"",
		"Self-contained specification. Do not assume parent-session memory.",
		"",
		"## Goal",
		state.taskText.trim() || "(no task text captured)",
		"",
		"## In-scope paths",
		state.touchedPaths.length ? state.touchedPaths.map((p) => `- \`${p}\``).join("\n") : "- (none yet)",
		"",
		"## Constraints",
		"- Do not edit files outside the in-scope list without updating this spec.",
		"- Run the repository tests that cover the in-scope paths.",
		"- Do not lower payments/ or auth/ policy floors.",
		"",
		"## Context this fresh session will not have",
		"- Parent prompt-cache (cold start; cache writes disabled on any prior compact summary).",
		"- Parent model's thinking blocks.",
		"",
	].join("\n");
	writeFileSync(path, markdown, "utf8");
	return { id, path, markdown };
}
