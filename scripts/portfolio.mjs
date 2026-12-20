import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const read = (file) => readFileSync(file, "utf8");
const extensions = ["", ".tsx", ".ts", ".jsx", ".js", ".mjs", ".css"];
const excluded =
	/(?:^|\/)(?:__tests__|tests?|fixtures?|stories|mocks|node_modules|__mocks__|\.storybook)\/|\.(?:test|spec|stories|d)\.[jt]sx?$/;

// Follow application imports, including lazy routes. Do not execute project code.
export function inspectApp(root, entries, workspace = root) {
	const pkg = JSON.parse(read(join(root, "package.json")));
	const declared = new Set(
		Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }),
	);
	if (!entries.length) throw new Error("Missing public application entry");
	const files = new Map();
	const edges = new Map();
	const external = new Map();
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
		edges.set(name, []);
		external.set(name, []);
		for (const match of text.matchAll(
			/(?:\b(?:import|export)\s+(?!type\b)(?:[^;"'\x60]*?\s+from\s*)?|\b(?:import|require)\s*\(\s*|@import\s*)["']([^"']+)["']/g,
		)) {
			const spec = match[1];
			if (!spec.startsWith(".") && !spec.startsWith("@/")) {
				const lib = spec
					.split("/")
					.slice(0, spec.startsWith("@") ? 2 : 1)
					.join("/");
				if (declared.has(lib)) {
					imports.add(lib);
					external.get(name).push(lib);
				}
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
					edges
						.get(name)
						.push(relative(root, file).split(sep).join("/"));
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
	// Track only modules reached through the public entry graph. Private subtrees
	// cannot contribute unfamiliar labels, even via a neutrally named child.
	const visible = new Set();
	const visit = (name) => {
		if (
			visible.has(name) ||
			!files.has(name) ||
			/(?:^|\/|[._-])(?:admin|studio|internal|auth|private|sandbox|dev|experiments?|staff|restricted|fixtures?|mocks?|server)(?:[./_-]|$)/.test(
				name.replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase(),
			)
		)
			return;
		visible.add(name);
		for (const child of edges.get(name) ?? []) visit(child);
	};
	for (const entry of entries) visit(entry);
	const controls = [...visible]
		.filter((file) => /\.[jt]sx?$/.test(file))
		.map((file) => files.get(file));
	const runtime = new Set(
		[...visible].flatMap((name) => external.get(name) ?? []),
	);
	const discovered = lockedPackages(
		root,
		runtime,
		pkg.dependencies ?? {},
		workspace,
	);
	return {
		source,
		ui,
		imports,
		typescript,
		declared,
		files,
		controls,
		discovered,
	};
}

// Prefer curated names and wording when available.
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

// Discover short, literal labels only on controls with an action or destination.
// Keep their exact wording instead of inferring behavior from implementation names.
const restricted =
	/\b(?:terms|privacy|personal|deletion|profile|menu|private|internal|secret|confidential|admin\w*|staff|studio|test|mock|preview-only|beta|debug|token|key|password|credential\w*|auth|email|address|phone|account|sign|log|session|disabled|unavailable|pending|experimental|prototype|soon|staging|hidden|development|demo|sandbox|delete|reset|clear|remove|revoke|payment|pay|confirm|cancel)\b/i;
const navigation =
	/^(?:skip|copy|review order|close|back|next|previous|continue|try|retry|go|visit|return|see|learn|select|dismiss|hide|toggle|finish|more|choose|check|accept|save changes|load more|contact|my|all|our|your|the)\b/i;

function discoverControls(sources) {
	const candidates = new Map();
	for (const source of sources) {
		const html = source.replace(
			/<!--[\s\S]*?-->|<(script|style|template|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,
			"",
		);
		const hidden = [];
		// Read tags without evaluating attributes. The arrow in an inline handler is not a closing bracket.
		const tags = /<(\/?)([A-Za-z][\w.:-]*)\b((?:=>|[^<>])*)>/g;
		for (const match of html.matchAll(tags)) {
			const [tag, closing, name, attrs] = match;
			const before = html.slice(
				Math.max(0, match.index - 120),
				match.index,
			);
			if (/(?:["'\x60]|\/\/[^\n]*|\bfalse\s*&&\s*\(?)\s*$/.test(before))
				continue;
			if (closing) {
				if (hidden.at(-1) === name) hidden.pop();
				continue;
			}
			const leaf =
				/\/\s*$/.test(attrs) ||
				/^(?:img|br|input|hr|source|meta|link|path|use|area|embed|wbr|track)$/.test(
					name,
				);
			if (
				hidden.length ||
				/\b(?:hidden|disabled|aria-hidden|aria-disabled|inert|sr-only|invisible)\b|display\s*:\s*["']?none|visibility\s*:\s*["']?hidden/i.test(
					attrs,
				) ||
				restricted.test(
					(name + " " + attrs).replace(/([a-z])([A-Z])/g, "$1 $2"),
				)
			) {
				if (!leaf) hidden.push(name);
				continue;
			}
			const button = /^(?:button|Button|MenuItem|input)$/.test(name);
			const link = /^(?:a|Link|NavLink)$/.test(name);
			if (!button && !link) continue;
			const target = attrs.match(
				/\s(?:href|to)\s*=\s*["'](\/(?!\/)|\.\/|#)([\w/-]+)["']/,
			)?.[2];
			const handler =
				/\s(?:onClick|onSelect|onPress|onclick)\s*=\s*(?!\{(?:null|false|undefined)\})[{"']/.test(
					attrs,
				);
			if (!target && !handler && !/\stype=["']submit["']/.test(attrs))
				continue;
			const after = html.slice(
				match.index + tag.length,
				match.index + tag.length + 400,
			);
			const text = leaf
				? null
				: after.match(
						/^\s*(?:<[\w.]+\b[^<>]*\/>\s*)?(?:<span>\s*)?([a-zA-Z][a-zA-Z \t\n\r-]{2,64}?)\s*<\//,
					)?.[1];
			const label = (
				text ??
				attrs.match(/\saria-label\s*=\s*["']([a-zA-Z -]+)["']/)?.[1]
			)
				?.trim()
				.replace(/\s+/g, " ");
			if (
				!label ||
				label.length > 42 ||
				!/^[a-zA-Z]{2,17}(?:[ -][a-zA-Z]{2,17}){1,4}$/.test(label) ||
				/[a-z][A-Z]|[A-Z]{6}/.test(label) ||
				restricted.test(label) ||
				navigation.test(label)
			)
				continue;
			const key = label.toLowerCase();
			const rank =
				(handler ? 3 : target ? 2 : 1) +
				(target?.replace(/[-/]/g, " ") === key ? 3 : 0);
			if (!candidates.has(key) || candidates.get(key).rank < rank)
				candidates.set(key, { label, rank });
		}
	}
	return [...candidates.values()]
		.sort((a, b) => b.rank - a.rank || a.label.localeCompare(b.label, "en"))
		.map(({ label }) => label);
}

function publicName(name) {
	return (
		/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(name) &&
		name.length >= 3 &&
		name.length <= 32 &&
		!restricted.test(name) &&
		!/(?:^|[-.])(?:eslint|prettier|types|test|mock|lint|plugin|polyfill|cli|fonts?|icons?|helpers?|utils?)(?:[-.]|$)/.test(
			name,
		)
	);
}

// A lockfile records the origin without sending dependency names to a registry.
// Unrecognized scopes, local aliases and private mirrors are never published.
function lockedPackages(root, imports, dependencies, workspace) {
	const lock = join(workspace, "package-lock.json");
	if (!existsSync(lock) || !lstatSync(lock).isFile()) return [];
	let records;
	try {
		records = JSON.parse(read(lock)).packages;
	} catch {
		return [];
	}
	const prefix = relative(workspace, root).split(sep).join("/");
	return [...imports].filter((name) => {
		if (
			packages.has(name) ||
			!Object.hasOwn(dependencies, name) ||
			!publicName(name)
		)
			return false;
		const spec = dependencies[name];
		if (!/^[~^<>=*0-9]/.test(spec) || spec.includes(":")) return false;
		const path = "node_modules/" + name;
		const record =
			records?.[prefix ? prefix + "/" + path : path] ?? records?.[path];
		return (
			record &&
			!record.dev &&
			!record.link &&
			!record.private &&
			!record.inBundle &&
			(!record.name || record.name === name) &&
			/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(record.version) &&
			/^sha512-[A-Za-z0-9+/]{86}==$/.test(record.integrity) &&
			record.resolved ===
				"https://registry.npmjs.org/" +
					name +
					"/-/" +
					name +
					"-" +
					record.version +
					".tgz"
		);
	});
}

// Ignore UI plumbing and the initial navigation already covered by the summary.
const supporting = new Set([
	"react-dom",
	"class-variance-authority",
	"lucide-react",
	"clsx",
	"tailwind-merge",
	"tw-animate-css",
	"cookie-parser",
	"class-validator",
	"class-transformer",
	"csrf-csrf",
	"reflect-metadata",
	"radix-ui",
]);
const familiar = new Set([
	"add expense",
	"add goal",
	"add income",
	"add savings",
	"apply suggestion",
	"export data",
	"stay on overview",
]);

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
export function compose({
	ui,
	stack,
	imports,
	sentences,
	actions,
	audience,
	controls = [],
	discovered = [],
}) {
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
	// Preserve curated text and reserve space for newly discovered controls, even on a full card.
	const base = sentences.filter(Boolean).join(" ");
	const options = discoverControls(controls).filter(
		(label) =>
			!familiar.has(label.toLowerCase()) &&
			!choices.some(([pattern]) =>
				new RegExp("^(?:" + pattern + ")$", "i").test(label),
			) &&
			!extras.includes(label.toLowerCase()) &&
			!base.toLowerCase().includes(label.toLowerCase()),
	);
	const unique = [...new Set(extras)].filter(
		(phrase) => !base.toLowerCase().includes(phrase.toLowerCase()),
	);
	const describe = (phrases, labels) =>
		base +
		(phrases.length
			? " " + audience + " can also " + phrases.join(" and ") + "."
			: "") +
		(labels.length
			? " Try " +
				labels.map((label) => "“" + label + "”").join(" or ") +
				"."
			: "");
	const added = [];
	const found = [];
	for (const label of options) {
		if (describe([], [label]).length <= 280) {
			found.push(label);
			break;
		}
	}
	for (const phrase of unique) {
		if (added.length + found.length >= 2) break;
		if (describe([...added, phrase], found).length <= 280)
			added.push(phrase);
	}
	for (const label of options) {
		if (added.length + found.length >= 2) break;
		if (
			!found.includes(label) &&
			describe(added, [...found, label]).length <= 280
		)
			found.push(label);
	}
	const summary = describe(added, found);
	const techStack = [];
	const known = [...packages]
		.filter(([name]) => imports.has(name))
		.map(([, label]) => label);
	const novel = [...new Set(discovered)]
		.filter(
			(name) =>
				publicName(name) &&
				!packages.has(name) &&
				!supporting.has(name),
		)
		.sort();
	for (const name of [...stack, ...novel.slice(0, 3), ...known, ...novel]) {
		if (
			name &&
			!techStack.some((item) => item.toLowerCase() === name.toLowerCase())
		)
			techStack.push(name);
		if (techStack.length === 10) break;
	}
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
		controls: app.controls,
		discovered: [...app.discovered, ...api.discovered],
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
