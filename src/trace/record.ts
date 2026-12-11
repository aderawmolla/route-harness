import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { DecisionRecord } from "../core/types.js";

const SECRET = /(api[_-]?key|authorization|bearer|sk-[a-zA-Z0-9]+|TOKEN=)/i;

export function redact(value: unknown): unknown {
	if (typeof value === "string") {
		if (SECRET.test(value)) return "[redacted]";
		return value;
	}
	if (Array.isArray(value)) return value.map(redact);
	if (value && typeof value === "object") {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
			out[k] = SECRET.test(k) ? "[redacted]" : redact(v);
		}
		return out;
	}
	return value;
}

export function appendJsonl(path: string, record: DecisionRecord): void {
	mkdirSync(dirname(path), { recursive: true });
	appendFileSync(path, `${JSON.stringify(redact(record))}\n`, "utf8");
}

export function defaultTracePath(cwd: string): string {
	return process.env.ROUTED_HARNESS_TRACE ?? `${cwd}/.pi/routed-harness/decisions.jsonl`;
}
