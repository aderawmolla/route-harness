import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";

/** USD per 1M tokens. */
export interface ModelPrice {
	input: number;
	output: number;
	cache_read: number;
	cache_write_5m: number;
	cache_write_1h?: number;
	cache_write_30m?: number;
	cache_ttl_seconds: number;
	as_of: string;
	source_url: string;
}

export interface PriceTable {
	as_of: string;
	models: Record<string, ModelPrice>;
}

export const DEFAULT_PRICES: PriceTable = {
	as_of: "2026-12-12",
	models: {
		"google/gemini-4-hydrogen": {
			input: 1.5,
			output: 7.5,
			cache_read: 0.15,
			cache_write_5m: 1.875,
			cache_ttl_seconds: 300,
			as_of: "2026-12-12",
			source_url: "https://ai.google.dev/gemini-api/docs/pricing",
		},
		"google/gemini-3.8-flash": {
			input: 0.75,
			output: 3.75,
			cache_read: 0.075,
			cache_write_5m: 0.9375,
			cache_ttl_seconds: 300,
			as_of: "2026-12-12",
			source_url: "https://ai.google.dev/gemini-api/docs/pricing",
		},
		"google/gemini-2.5-flash-lite": {
			input: 0.1,
			output: 0.4,
			cache_read: 0.01,
			cache_write_5m: 0.125,
			cache_ttl_seconds: 300,
			as_of: "2026-12-12",
			source_url: "https://ai.google.dev/gemini-api/docs/pricing",
		},
		"openai/gpt-6-luna": {
			input: 0.1,
			output: 0.5,
			cache_read: 0.01,
			cache_write_5m: 0.125,
			cache_write_30m: 0.125,
			cache_ttl_seconds: 1800,
			as_of: "2026-12-12",
			source_url: "https://developers.openai.com/api/docs/pricing",
		},
	},
};

export function loadPrices(explicitPath?: string): PriceTable {
	const path =
		explicitPath ??
		process.env.ROUTED_HARNESS_PRICES ??
		resolve(process.cwd(), "config/model_prices.yaml");
	if (!existsSync(path)) return structuredClone(DEFAULT_PRICES);
	const parsed = parseYaml(readFileSync(path, "utf8")) as PriceTable;
	if (!parsed?.models || Object.keys(parsed.models).length === 0) {
		throw new Error(`Price table at ${path} has empty models`);
	}
	return parsed;
}

export function priceFor(table: PriceTable, provider: string, modelId: string): ModelPrice {
	const key = `${provider}/${modelId}`;
	const found = table.models[key];
	if (!found) throw new Error(`No price for ${key}; refusing to invent one`);
	return found;
}

export function perToken(usdPerMillion: number): number {
	return usdPerMillion / 1_000_000;
}