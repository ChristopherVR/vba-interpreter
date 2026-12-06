// What the Worker does with a visitor's source: list its macros, show its tree, run a macro. It
// is plain TypeScript with no Worker API, so the documentation tests run it directly, and the
// tests run every VBA example of the guide through it: the output a page shows is the output a
// Run button produces.
import { createInterpreter, type VbaProgramOptions } from 'vba-interpreter';
import { forEachChild, parseModule, tokenizeForHighlight } from 'vba-interpreter/lang';
import { toStr, type VbaUi } from 'vba-interpreter/runtime';
import { EXAMPLE_LOCALE } from './locale';
import { createBook, makeGlobals } from '../../../examples/lib/spreadsheet';
import { PLAYGROUND_LIMITS } from './limits';
import type { Analysis, CellValue, Inspection, Outcome, TreeNode } from './protocol';

const moduleOf = (source: string): VbaProgramOptions['modules'] => [
	{ name: 'Module1', kind: 'standard', source: source.replace(/\r?\n/g, '\r\n') },
];

/** Lists the macros, the problems and the highlighting of a source, without running it. */
export function analyze(source: string): Analysis {
	const program = createInterpreter({
		modules: moduleOf(source),
		globalObject: makeGlobals(createBook(['Sheet1'])),
	});
	try {
		return {
			macros: program
				.procedures()
				.filter((p) => p.isMacro)
				.map((p) => ({ name: p.name, canRun: p.canRun })),
			problems: program.diagnostics.map((d) => ({
				line: d.span.start.line,
				column: d.span.start.column,
				code: d.code,
				message: d.message,
				severity: d.severity === 'error' ? 'error' : 'warning',
			})),
			tokens: tokenizeForHighlight(source).map((t) => ({
				kind: t.kind,
				start: t.span.start.offset,
				end: t.span.end.offset,
			})),
		};
	} finally {
		program.dispose();
	}
}

/** The most tree nodes the inspector sends, so a huge module cannot flood the page. */
export const MAX_TREE_NODES = 3000;

type Node = Parameters<typeof forEachChild>[0];

/** A short label for a node: its name, operator or literal text when it has one. */
function labelOf(node: Node): string {
	const n = node as unknown as Record<string, unknown>;
	const name = n['name'];
	if (typeof name === 'string') return name;
	if (name && typeof name === 'object' && typeof (name as { name?: unknown }).name === 'string')
		return (name as { name: string }).name;
	for (const key of ['operator', 'text', 'value']) {
		const v = n[key];
		if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
			return JSON.stringify(v);
	}
	return '';
}

/** The parse tree of a source as the inspector shows it, breadth bounded by MAX_TREE_NODES. */
export function inspect(source: string): Inspection {
	const { module } = parseModule(source);
	let nodes = 0;
	let truncated = false;
	const build = (node: Node): TreeNode => {
		nodes++;
		const children: TreeNode[] = [];
		forEachChild(node, (child) => {
			if (nodes >= MAX_TREE_NODES) {
				truncated = true;
				return;
			}
			children.push(build(child));
		});
		return { kind: node.kind, label: labelOf(node), line: node.span.start.line, children };
	};
	return { tree: build(module), nodes, truncated };
}

/** Runs one macro against a fresh one-sheet workbook. */
export async function runMacro(
	source: string,
	macro: string,
	host: { readonly print: (line: string) => void; readonly ui: VbaUi },
): Promise<Outcome> {
	const book = createBook(['Sheet1']);
	const program = createInterpreter({
		modules: moduleOf(source),
		globalObject: makeGlobals(book),
		session: { debug: { print: host.print }, ui: host.ui, locale: EXAMPLE_LOCALE },
		limits: PLAYGROUND_LIMITS,
	});
	try {
		const started = performance.now();
		const result = await program.run(macro);
		const ms = performance.now() - started;
		const detail =
			result.message ??
			(result.error
				? `Error ${result.error.number}: ${result.error.description}${
						result.error.line ? ` (line ${result.error.line})` : ''
					}`
				: '');
		const cells: CellValue[] = [];
		for (const [address, value] of book.sheets[0]!.cells) {
			const match = /^([A-Z])(\d+)$/.exec(address);
			if (!match) continue;
			const column = match[1]!.charCodeAt(0) - 64;
			cells.push({ address, row: Number(match[2]), column, text: safeText(value) });
		}
		cells.sort((a, b) => a.row - b.row || a.column - b.column);
		return { status: result.status, detail, cells, steps: result.steps ?? 0, ms };
	} finally {
		program.dispose();
	}
}

function safeText(value: Parameters<typeof toStr>[0]): string {
	try {
		return toStr(value);
	} catch {
		return '#VALUE!';
	}
}
