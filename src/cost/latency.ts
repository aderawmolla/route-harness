/** Inclusive p95 of recorded LLM-call latencies (milliseconds). */
export function p95LatencyMs(samples: readonly number[]): number | null {
	const clean = samples.filter((n) => Number.isFinite(n) && n >= 0);
	if (!clean.length) return null;
	const sorted = [...clean].sort((a, b) => a - b);
	const idx = Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1);
	return sorted[Math.max(0, idx)];
}

export function exceedsLatencyTarget(samples: readonly number[], targetMs: number): boolean {
	const p95 = p95LatencyMs(samples);
	return p95 !== null && p95 > targetMs;
}
