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

test("discover unfamiliar capabilities and public dependencies and drop them when removed", (t) => {
	const root = mkdtempSync(join(tmpdir(), "discovery-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	function put(name, text) {
		const file = join(root, name);
		mkdirSync(dirname(file), { recursive: true });
		writeFileSync(file, text);
	}
	const button =
		"<button onClick={() => run()}><Icon />Transcribe podcasts</button>";
	const disabled = button.replace("<button", "<button disabled");
	const link = '<a href="/acoustic-fingerprints">Acoustic fingerprints</a>';
	const hidden = "<section hidden>" + button + "</section>";
	const other =
		'<button onClick={go} aria-label="Personal email" />' +
		"<button onClick={go}>Decode secret keys</button>" +
		"<button onClick={go}>Rotate A9c112</button>" +
		"<button onClick={go}>Delete records</button>" +
		'<button id="inactive">Rotate drawings</button><p>Translate captions</p>';
	const entry = "src/main.tsx";
	const pkg = "";
	put("server/package.json", "{}");
	put("server/src/main.ts", "export {}");
	const direct = [
		"wavesurfer.js",
		"@private/audio",
		"unused-module",
		"mirror-audio",
		"unlisted",
		"phantom",
		"private-module",
		"fixture-module",
	];
	const manifest = {
		dependencies: Object.fromEntries(direct.map((n) => [n, "^1.0.0"])),
		devDependencies: { "test-only": "1" },
	};
	put(pkg + "package.json", JSON.stringify(manifest));
	const record = (n) => ({
		version: "1.0.0",
		resolved: "https://registry.npmjs.org/" + n + "/-/" + n + "-1.0.0.tgz",
		integrity: "sha512-" + "a".repeat(86) + "==",
	});
	const packages = Object.fromEntries(
		direct
			.filter((n) => n !== "unlisted")
			.map((n) => ["node_modules/" + n, record(n)]),
	);
	packages["node_modules/mirror-audio"].resolved =
		"https://mirror.invalid/mirror-audio/-/mirror-audio-1.0.0.tgz";
	put("package-lock.json", JSON.stringify({ packages }));
	const path = pkg + "src/";
	const base =
		'import "' +
		"./" +
		'admin/Dashboard"; import "mirror-audio"; import "@private/audio"; import "unlisted"; import "private-module"; import "test-only";\n' +
		'// import "phantom";\nexport const Item=()=><>' +
		other +
		hidden +
		disabled +
		"</>";
	put(path + "admin/Dashboard.jsx", 'import "../Widgets";');
	put(
		path + "Widgets.jsx",
		'import "fixture-module"; export const Hidden=()=>' + button,
	);
	put(
		path + "Wave.jsx",
		'import Wave from "wavesurfer.js/dist/wavesurfer.esm.js";export const WaveView=()=><>' +
			button +
			link +
			"</>",
	);
	put(entry, base);
	const before = portfolio(root);
	assert.doesNotMatch(
		JSON.stringify(before),
		/transcribe|fingerprints|secret|personal email|records|captions|rotate|wavesurfer|fixture|private|unlisted|unused|mirror|phantom/i,
	);
	put(entry, base + '\nimport("./Wave");');
	const after = portfolio(root);
	assert.match(after.summary, /Transcribe podcasts/);
	assert.match(after.summary, /Acoustic fingerprints/);
	assert(
		after.techStack.includes("wavesurfer.js"),
		after.techStack.join(", "),
	);
	assert.doesNotMatch(
		JSON.stringify(after),
		/secret|personal email|records|captions|rotate|fixture|private|unlisted|unused|mirror|phantom/i,
	);
	assert.deepEqual(after, portfolio(root));
	assert(after.summary.length <= 280 && after.techStack.length <= 10);
	put(entry, base);
	assert.deepEqual(portfolio(root), before);
});
