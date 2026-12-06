// The playground's engine: what the Worker does with the visitor's source. It is plain
// TypeScript with no Worker API, so the documentation tests run it directly.
import { createInterpreter, type VbaProgramOptions } from 'vba-interpreter';
import { tokenizeForHighlight } from 'vba-interpreter/lang';
import { toStr, type VbaUi } from 'vba-interpreter/runtime';
import { createBook, makeGlobals } from '../../../examples/lib/spreadsheet';
import { PLAYGROUND_LIMITS } from './limits';
import type { Analysis, CellValue, Outcome } from './protocol';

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
		session: { debug: { print: host.print }, ui: host.ui },
		limits: PLAYGROUND_LIMITS,
	});
	try {
		const result = await program.run(macro);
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
		return { status: result.status, detail, cells, steps: result.steps ?? 0 };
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
