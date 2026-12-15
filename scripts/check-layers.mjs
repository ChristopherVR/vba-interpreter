// Checks the package's layering (docs/architecture.md): each directory of src/ may import only the
// layers below it, and the modules have no import cycles. Test files may import any layer (they
// are not shipped), but still count for nothing else.
//
//   lang       syntax: lexer, parser, AST
//   numeric    bounded pure arithmetic shared by constant folding and runtime operators
//   runtime    values, operators, library, host object protocol (knows no syntax)
//   semantic   binding of the AST: symbols, scopes, types, call sites (knows no values)
//   exec       the executor contract and the pieces every executor shares (guard, outcomes,
//              compile gate) over lang, runtime and semantic
//   interp     the tree-walking executor
//   conformance  the corpus runner (a test helper over the contract)
//   node       the Node platform (the only layer that may import node: modules); a leaf
//   browser    the browser platform (the only layer that may use DOM globals); a leaf
//   index.ts   the package root (the interpreter and the contract)
//
// Outside node/ no shipped module imports a Node built-in, and outside browser/ none reads a DOM
// global: the runtime and both executors run anywhere, and reach the outside world only through
// the platform a host passes in.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src');

const ALLOWED = {
	lang: ['lang'],
	numeric: ['numeric'],
	runtime: ['runtime', 'numeric'],
	semantic: ['semantic', 'lang', 'numeric'],
	exec: ['exec', 'lang', 'runtime', 'semantic'],
	interp: ['interp', 'exec', 'semantic', 'runtime', 'lang'],
	conformance: ['conformance', 'exec', 'runtime'],
	node: ['node', 'runtime'],
	browser: ['browser', 'runtime'],
	'index.ts': ['interp', 'exec'],
};

function files(dir) {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) out.push(...files(path));
		else if (entry.name.endsWith('.ts')) out.push(path);
	}
	return out;
}

const IMPORT = /^\s*(import|export)\s+(type\s+)?(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

function resolveImport(from, spec) {
	const base = resolve(dirname(from), spec);
	for (const candidate of [`${base}.ts`, join(base, 'index.ts')]) {
		try {
			readFileSync(candidate);
			return candidate;
		} catch {
			// try the next form
		}
	}
	return undefined;
}

const layerOf = (file) => relative(root, file).split(/[\\/]/)[0];
const NODE_BUILTINS = new Set([
	'fs',
	'fs/promises',
	'path',
	'os',
	'child_process',
	'net',
	'http',
	'https',
	'url',
	'worker_threads',
	'crypto',
	'process',
	'module',
	'vm',
]);
/** DOM globals no shipped module outside browser/ may read, and Node globals outside node/. */
const DOM_GLOBAL =
	/(?<![.\w$])(?:window|document|navigator|localStorage|sessionStorage|indexedDB|XMLHttpRequest|WebSocket|fetch|importScripts)\s*[.(]/;
const NODE_GLOBAL = /(?<![.\w$])(?:process\.(?:env|cwd|platform|exit)|require\s*\()/;
/** Tooling that is never shipped: the corpus runner, fixtures and the Office capture scripts. */
const isTooling = (file) => /[\\/](conformance|__fixtures__|office-capture)[\\/]/.test(file);
const withoutComments = (text) => text.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const problems = [];
const graph = new Map();

for (const file of files(root)) {
	const text = readFileSync(file, 'utf8');
	const layer = layerOf(file);
	const isTest = file.endsWith('.test.ts') || isTooling(file);
	const edges = [];
	for (const match of text.matchAll(IMPORT)) {
		const spec = match[3];
		if (!isTest && layer !== 'node' && (spec.startsWith('node:') || NODE_BUILTINS.has(spec)))
			problems.push(`${relative(root, file)}: only node/ may import the Node built-in '${spec}'`);
		if (!spec.startsWith('.')) continue;
		const target = resolveImport(file, spec);
		if (!target) {
			problems.push(`${relative(root, file)}: cannot resolve '${spec}'`);
			continue;
		}
		const targetLayer = layerOf(target);
		const allowed = ALLOWED[layer];
		if (!allowed) problems.push(`${relative(root, file)}: unknown layer '${layer}'`);
		else if (!isTest && !allowed.includes(targetLayer))
			problems.push(
				`${relative(root, file)}: layer '${layer}' must not import '${targetLayer}' (${spec})`,
			);
		if (!match[2] && !isTest) edges.push(target);
	}
	graph.set(file, edges);
	if (!isTest && !['node', 'browser', 'conformance'].includes(layer)) {
		const code = withoutComments(text);
		if (DOM_GLOBAL.test(code))
			problems.push(`${relative(root, file)}: reads a DOM global outside browser/`);
		if (layer !== 'node' && NODE_GLOBAL.test(code))
			problems.push(`${relative(root, file)}: reads a Node global outside node/`);
	}
}

// node/ and browser/ are leaves: no other layer imports them (tests aside).
for (const [file, edges] of graph)
	for (const target of edges)
		if (['node', 'browser'].includes(layerOf(target)) && layerOf(file) !== layerOf(target))
			problems.push(
				`${relative(root, file)}: must not import the platform layer ${layerOf(target)}/`,
			);

// Cycle detection over value imports (type-only imports are erased and cannot form a run-time cycle).
const state = new Map();
const stack = [];
function visit(file) {
	state.set(file, 'open');
	stack.push(file);
	for (const next of graph.get(file) ?? []) {
		if (state.get(next) === 'open') {
			const cycle = stack.slice(stack.indexOf(next)).map((f) => relative(root, f));
			problems.push(`import cycle: ${[...cycle, relative(root, next)].join(' -> ')}`);
		} else if (!state.has(next)) visit(next);
	}
	stack.pop();
	state.set(file, 'done');
}
for (const file of graph.keys()) if (!state.has(file)) visit(file);

if (problems.length > 0) {
	console.error(problems.join('\n'));
	process.exit(1);
}
console.log(`layers ok: ${graph.size} modules`);
