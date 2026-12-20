import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { portfolio } from "./portfolio.mjs";

test("only reachable features and technologies affect the public card", (t) => {
	const root = mkdtempSync(join(tmpdir(), "portfolio-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const put = (path, text) => {
		const file = join(root, path);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, text);
	};
	put("server/package.json", "{}");
	put("server/src/main.ts", "export {}");
	put(
		"package.json",
		JSON.stringify({
			dependencies: {
				react: "1",
				recharts: "1",
				"@internal/private": "1",
			},
		}),
	);
	put(
		"src/New.jsx",
		'import { Chart } from "recharts"; import "@internal/private"; export const New = () => <button>Export transactions</button>',
	);
	put("src/Hidden.test.jsx", "<button>Export CSV</button>");
	const basic = 'import React from "react"; // entry\n';
	put("src/main.tsx", basic);
	const before = portfolio(root);
	assert.ok(!before.techStack.includes("Recharts"));
	assert.ok(!before.summary.includes("export transactions"));
	put("src/main.tsx", basic + 'import("./New"); import "./Hidden.test.jsx";');
	const next = portfolio(root);
	assert.ok(next.summary.includes("export transactions"), next.summary);
	assert.ok(next.techStack.includes("Recharts"));
	assert.doesNotMatch(
		JSON.stringify(next),
		/internal|private|export data as CSV/i,
	);
	assert.deepEqual(next, portfolio(root));
	assert.ok(next.summary.length <= 280 && next.techStack.length <= 10);
	put("src/main.tsx", basic);

	assert.deepEqual(portfolio(root), before);
});
