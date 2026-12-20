import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const read = (file) => readFileSync(file, "utf8");
const extensions = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".css"];
const excluded =
	/(?:^|\/)(?:__tests__|tests?|fixtures?|stories|mocks|node_modules|__mocks__|\.storybook)\/|\.(?:test|spec|stories|d)\.[jt]sx?$/;

// Follow application imports, including lazy routes. Do not execute project code.
export function inspectApp(root, entries) {
	const pkg = JSON.parse(read(join(root, "package.json")));
	const declared = new Set(
		Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }),
	);
	if (!entries.length) throw new Error("Missing public application entry");
	const files = new Map();
	const imports = new Set();
	const pending = entries.map((file) => resolve(root, file));
	while (pending.length) {
		const path = pending.pop();
		const name = relative(root, path).split(sep).join("/");
		if (!name.startsWith("src/") || excluded.test(name) || files.has(name))
			continue;
		const parts = name.split("/");
		if (
			parts.some((_, i) =>
				lstatSync(
					join(root, ...parts.slice(0, i + 1)),
				).isSymbolicLink(),
			)
		)
			continue;
		const text = read(path).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
		files.set(name, text);
		for (const match of text.matchAll(
			/(?:\b(?:import|export)\s+(?!type\b)(?:[^;"'\x60]*?\s+from\s*)?|\b(?:import|require)\s*\(\s*|@import\s*)["']([^"']+)["']/g,
		)) {
			const spec = match[1];
			if (!spec.startsWith(".") && !spec.startsWith("@/")) {
				const lib = spec
					.split("/")
					.slice(0, spec.startsWith("@") ? 2 : 1)
					.join("/");
				if (declared.has(lib)) imports.add(lib);
				continue;
			}
			const base = spec.startsWith("@/")
				? resolve(root, "src", spec.slice(2))
				: resolve(dirname(path), spec);
			if (!base.startsWith(resolve(root, "src") + sep)) continue;
			for (const stem of [base, join(base, "index")]) {
				const file = extensions
					.map((ext) => stem + ext)
					.find(
						(candidate) =>
							/\.(?:[jt]sx?|mjs|css)$/.test(candidate) &&
							existsSync(candidate) &&
							lstatSync(candidate).isFile(),
					);
				if (file) {
					pending.push(file);
					break;
				}
			}
		}
	}
	if (!files.size) throw new Error("No application sources");
	const source = [...files.values()].join("\n");
	const ui = [...files]
		.filter(
			([name]) =>
				/\.[jt]sx$/.test(name) &&
				!/\/(?:admin|studio|internal|auth|private|sandbox|dev|experiments?)\//i.test(
					name,
				),
		)
		.map(([, s]) => s)
		.join("\n");
	const typescript = [...files.keys()].some((n) => /\.tsx?$/.test(n));
	return { source, ui, imports, typescript, declared, files };
}

// Publish only known technology names and user-facing phrases. No arbitrary
// source strings, package scopes or private identifiers reach the public file.
const packages = new Map(
	Object.entries({
		"@tanstack/react-query": "TanStack Query",
		"@tanstack/react-table": "TanStack Table",
		"@reduxjs/toolkit": "Redux Toolkit",
		"react-redux": "Redux",
		zustand: "Zustand",
		jotai: "Jotai",
		"@apollo/client": "Apollo Client",
		graphql: "GraphQL",
		"@trpc/client": "tRPC",
		recharts: "Recharts",
		"chart.js": "Chart.js",
		"react-chartjs-2": "Chart.js",
		d3: "D3.js",
		"socket.io": "Socket.IO",
		"socket.io-client": "Socket.IO",
		"react-i18next": "i18next",
		"react-hook-form": "React Hook Form",
		"styled-components": "Styled Components",
		three: "Three.js",
		"@react-three/fiber": "React Three Fiber",
		leaflet: "Leaflet",
		"mapbox-gl": "Mapbox GL",
		"@stripe/react-stripe-js": "Stripe",
		stripe: "Stripe",
		paypal: "PayPal",
		"@nestjs/graphql": "GraphQL",
		ioredis: "Redis",
		redis: "Redis",
		bullmq: "BullMQ",
		"drizzle-orm": "Drizzle ORM",
		mongoose: "Mongoose",
		mongodb: "MongoDB",
		"@prisma/client": "Prisma",
		pg: "PostgreSQL",
		postgres: "PostgreSQL",
		"better-sqlite3": "SQLite",
		firebase: "Firebase",
		"@nestjs/core": "NestJS",
		vue: "Vue.js",
		svelte: "Svelte",
		"@angular/core": "Angular",
		next: "Next.js",
		react: "React",
		"react-router-dom": "React Router",
		gsap: "GSAP",
		motion: "Motion",
		"framer-motion": "Framer Motion",
		axios: "Axios",
		"@mui/material": "Material UI",
		"@chakra-ui/react": "Chakra UI",
		"vue-router": "Vue Router",
		pinia: "Pinia",
		"@sveltejs/kit": "SvelteKit",
		nuxt: "Nuxt",
		"@nestjs/bullmq": "BullMQ",
		"@nestjs/websockets": "WebSockets",
		"drizzle-kit": "Drizzle",
		typeorm: "TypeORM",
		"@prisma/adapter-pg": "PostgreSQL",
		"@dnd-kit/core": "dnd kit",
		dexie: "Dexie.js",
		"pdf-lib": "pdf-lib",
		jspdf: "jsPDF",
		"pdfjs-dist": "PDF.js",
		echarts: "Apache ECharts",
		highcharts: "Highcharts",
		"@visx/visx": "Visx",
		"maplibre-gl": "MapLibre",
		"@tiptap/react": "Tiptap",
		quill: "Quill",
		"monaco-editor": "Monaco Editor",
		"@codemirror/view": "CodeMirror",
		express: "Express",
		fastify: "Fastify",
		hono: "Hono",
		"better-auth": "Better Auth",
		"next-auth": "Auth.js",
		vite: "Vite",
		tailwindcss: "Tailwind CSS",
		shiki: "Shiki",
		zod: "Zod",
	}),
);

function labels(source) {
	const visible = source.replace(/<!--[\s\S]*?-->/g, "");
	const pattern =
		/<(button|Button|a|Link|h[12]|NavLink|MenuItem)\b((?:[^>]|=>)*?)>\s*([^<>{}]{2,70})\s*<\/\1>/g;
	const result = new Set();
	for (const [, , attributes, text] of visible.matchAll(pattern)) {
		if (
			/\b(?:hidden|disabled|aria-hidden|aria-disabled)\b/.test(attributes)
		)
			continue;
		result.add(text.trim().toLowerCase().replace(/\s+/g, " "));
	}
	for (const [, attrs] of visible.matchAll(
		/<(?:Button|button|a|Link|input|NavLink)\b([^>]*?)>/g,
	)) {
		if (/\b(?:hidden|disabled|aria-hidden|aria-disabled)\b/.test(attrs))
			continue;
		const label = attrs.match(
			/\b(?:aria-label|title)=["']([a-z][a-z ]{3,44})["']/i,
		)?.[1];
		if (label) result.add(label.trim().toLowerCase());
	}
	return result;
}

// Recognize actions in page headings, links and controls, not comments or prose.
export function compose({ ui, stack, imports, sentences, actions, audience }) {
	const shown = labels(ui);
	const choices = [
		...actions,
		[
			"export (?:as |to )?csv|download csv|csv export",
			"export data as CSV",
		],
		["export (?:as |to )?pdf|download pdf|pdf export", "download a PDF"],
		["import (?:from )?csv|upload csv", "import data from CSV"],
		["notification settings|manage notifications", "manage notifications"],
		["switch language|change language|choose language", "switch languages"],
		["advanced search", "use advanced search"],
		["advanced filters", "refine results with advanced filters"],
		["save search|save this search", "save searches"],

		[
			"weekly reports|monthly reports|annual reports",
			"review periodic reports",
		],
		["notifications|notification center", "check notifications"],
		["analytics dashboard|view analytics", "review analytics"],
		["offline mode|work offline", "work offline"],
		["bookmarks|view bookmarks", "find bookmarked items"],
		["live chat|start chat", "start a live chat"],
	];
	const extras = [
		...new Set(
			choices
				.filter(([pattern]) =>
					[...shown].some((label) =>
						new RegExp("^(?:" + pattern + ")$", "i").test(label),
					),
				)
				.map(([, phrase]) => phrase),
		),
	];
	const verbs =
		"add bookmark build compare create customize download edit export filter import manage organize plan print save schedule search set share track upload view";
	const subjects =
		"alerts analytics annual articles attachments audio balances bookings bookmarks budgets calendar calendars cards cars categories charts chats checklists clips collections comments comparisons conversations custom daily dashboards data decks deliveries documents downloads episodes events expenses favorites files filters flashcards forms gifts goals group highlights history images income insights invoices lists maps messages monthly notes notifications orders personal playlists products progress purchases questions quizzes rankings ratings receipts recent recommendations recurring reminders rental rentals replies reports results reviews routes routines sample saved schedules scores searches sessions sets settings shared spending stories study subscriptions summaries tags templates themes tickets timelines transactions transcripts travel trends trips upcoming vehicles videos vouchers weekly wishlists yearly";
	for (const label of [...shown].sort()) {
		if (
			choices.some(([pattern]) =>
				new RegExp("^(?:" + pattern + ")$", "i").test(label),
			)
		)
			continue;
		const [verb, ...words] = label.split(" ");
		if (
			verbs.split(" ").includes(verb) &&
			words.length > 0 &&
			words.length <= 4 &&
			words.every((word) => subjects.split(" ").includes(word))
		)
			extras.push(label);
	}
	let summary = sentences.filter(Boolean).join(" ");
	const additions = [];
	for (const phrase of new Set(extras)) {
		if (summary.toLowerCase().includes(phrase.toLowerCase())) continue;
		const next = [...additions, phrase];
		if (
			(summary + " " + audience + " can also " + next.join(" and ") + ".")
				.length <= 280
		)
			additions.push(phrase);
		if (additions.length === 2) break;
	}
	if (additions.length)
		summary +=
			" " + audience + " can also " + additions.join(" and ") + ".";
	const techStack = [
		...new Set(
			[
				...stack,
				...[...packages]
					.filter(([name]) => imports.has(name))
					.map(([, label]) => label),
			].filter(Boolean),
		),
	].slice(0, 8);
	if (
		summary.length < 25 ||
		summary.length > 280 ||
		/[<>\p{Cc}\p{Cf}]|https?:|www\.|\S@\S/iu.test(summary) ||
		!techStack.length ||
		techStack.some((t) => !/^[A-Za-z0-9.][A-Za-z0-9 .#+/-]{0,31}$/.test(t))
	)
		throw new Error("Invalid portfolio metadata");
	return { summary, techStack };
}

export function portfolio(root) {
	const app = inspectApp(root, ["src/main.tsx"]);
	const api = inspectApp(join(root, "server"), ["src/main.ts"]);
	const imports = new Set([...app.imports, ...api.imports]);
	const schema = join(root, "server/prisma/schema.prisma");
	const features = [
		app.ui.includes("DashboardView") && "track cash flow",
		app.ui.includes("BudgetManagerView") && "compare spending with budgets",
		app.ui.includes("SavingsGoalsView") && "follow savings goals",
	].filter(Boolean);
	return compose({
		ui: app.ui,
		imports,
		audience: "Users",
		stack: [
			imports.has("react") && "React",
			app.typescript && "TypeScript",
			imports.has("@nestjs/core") && "NestJS",
			imports.has("@prisma/client") && "Prisma",
			existsSync(schema) &&
				/provider\s*=\s*"postgresql"/.test(read(schema)) &&
				"PostgreSQL",
		],
		sentences: [
			features.length
				? "Use sample transactions in your browser to " +
					new Intl.ListFormat("en").format(features) +
					"."
				: "Explore a personal finance demo with sample transactions.",
			api.source.includes("GoCardlessBankDataClient") &&
				api.source.includes("importTransactions(") &&
				"The full app also supports read-only bank imports.",
		],
		actions: [
			[
				"export transactions|download transactions",
				"export transactions",
			],
			[
				"add recurring expense|recurring expenses",
				"manage recurring expenses",
			],
			["spending insights|spending trends", "explore spending trends"],
			["scan receipt|scan a receipt", "scan receipts"],
			["split expense|split an expense", "split expenses"],
		],
	});
}
export function formatPortfolio(data) {
	return JSON.stringify(data, null, "\t") + "\n";
}

if (
	process.argv[1] &&
	resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
	const card = formatPortfolio(portfolio(root));
	if (process.argv[2]) writeFileSync(join(root, process.argv[2]), card);
	else process.stdout.write(card);
}
