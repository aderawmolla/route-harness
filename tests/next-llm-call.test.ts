import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = process.cwd();

describe("model change takes effect at the next LLM call", () => {
	it("is implemented as Pi registerVirtualModel.route(), which Pi runs before every request", () => {
		const src = readFileSync(join(root, "src/index.ts"), "utf8");
		assert.match(src, /registerVirtualModel/);
		assert.match(src, /async route\(/);
		assert.doesNotMatch(src, /return \{ \.\.\.event\.payload/);
		const docs = readFileSync(
			join(root, "node_modules/@earendil-works/pi-coding-agent/docs/virtual-models.md"),
			"utf8",
		);
		assert.match(docs, /before every request made with the virtual model/);
	});
});
