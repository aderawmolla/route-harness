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
	as_of: "2026-12-11",
	models: {
		"anthropic/claude-sonnet-5-5": {
			input: 2.0,
			output: 10.0,
			cache_read: 0.1,
			cache_write_5m: 2.5,
			cache_write_1h: 4.0,
			cache_ttl_seconds: 300,
			as_of: "2026-12-11",
			source_url: "https://platform.claude.com/docs/en/about-claude/pricing",
		},
		"anthropic/claude-haiku-5-5": {
			input: 0.1,
			output: 0.5,
			cache_read: 0.01,
			cache_write_5m: 0.125,
			cache_write_1h: 0.2,
			cache_ttl_seconds: 300,
			as_of: "2026-12-11",
			source_url: "https://platform.claude.com/docs/en/about-claude/pricing",
		},
		"openai/gpt-6-luna": {
			input: 0.1,
			output: 0.5,
			cache_read: 0.01,
			cache_write_5m: 0.125,
			cache_write_30m: 0.125,
			cache_ttl_seconds: 1800,
			as_of: "2026-12-11",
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
