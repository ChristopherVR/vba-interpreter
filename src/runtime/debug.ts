// The Debug object ([MS-VBAL] 6.1.3.2 family): Debug.Print with VBA's print-zone layout and
// Debug.Assert. Output goes to the session's sink.
import { scalar, toStr } from './coerce';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { printSpaces, spcMove, tabMove, type PrintMove } from './print-position';
import type { VbaSession } from './session';
import type { Value } from './value';

/** One piece of a Print list: an expression, a separator, `Spc(n)` or `Tab([n])`. */
export type PrintPart =
	| { readonly value: Value }
	| { readonly sep: ';' | ',' }
	| { readonly spc: number }
	| { readonly tab: number | undefined };

/** Print zones are 14 columns wide. */
const ZONE = 14;
const CRLF = String.fromCharCode(13, 10);

/**
 * How Print writes one value: numbers get a sign space before and a space after, dates a space
 * after (Excel's Print # output, captured in the file_print conformance case).
 */
export function printValue(v: Value, env: VbaEnv = DEFAULT_ENV): string {
	v = scalar(v);
	switch (v.vt) {
		case 0:
			return '';
		case 1:
			return 'Null';
		case 2:
		case 3:
		case 4:
		case 5:
		case 6:
		case 14:
		case 17:
		case 20: {
			const s = toStr(v, env);
			return `${s.startsWith('-') ? '' : ' '}${s} `;
		}
		case 7:
			return `${toStr(v, env)} `;
		default:
			return toStr(v, env);
	}
}

/**
 * Lays out a Print list; `newline` is false when the list ends in a separator. A `Tab(n)` to a
 * column before the current one starts a new line (CR LF in `text`), as VBA does. `startColumn`
 * is where the line already stands (a `Print #` that continues the line an earlier one left open).
 * With a `width` (`Width #`), an item that would pass it starts a new line, unless the line is
 * empty: a long item is not split. `Spc` and `Tab` keep to that width as print-position.ts says.
 */
export function printLine(
	parts: readonly PrintPart[],
	env: VbaEnv = DEFAULT_ENV,
	startColumn = 0,
	width = 0,
): { text: string; newline: boolean } {
	let text = '';
	// A line continued from an earlier Print # starts at its column.
	let lineStart = -startColumn;
	let newline = true;
	const column = (): number => text.length - lineStart;
	const move = ({ newLine, spaces }: PrintMove): void => {
		if (newLine) {
			text += CRLF;
			lineStart = text.length;
		}
		text += printSpaces(spaces, text.length, env);
	};
	for (const part of parts) {
		newline = true;
		if ('value' in part) {
			const item = printValue(part.value, env);
			if (width > 0 && column() > 0 && column() + item.length > width) {
				text += CRLF;
				lineStart = text.length;
			}
			text += item;
		} else if ('sep' in part) {
			newline = false;
			if (part.sep === ',') text += ' '.repeat(ZONE - (column() % ZONE));
		} else if ('spc' in part) move(spcMove(part.spc, column(), width));
		else {
			move(
				part.tab === undefined
					? { newLine: false, spaces: ZONE - (column() % ZONE) }
					: tabMove(part.tab, column(), width),
			);
			newline = false;
		}
	}
	return { text, newline };
}

/** An open line longer than this goes to the sink as it is, so it cannot grow without bound. */
const MAX_OPEN_LINE = 65_536;

/**
 * `Debug.Print ...`: one sink line per printed line. A trailing separator leaves the line open for
 * the next Debug.Print when the session keeps lines open (`continueDebugLines`), else it ends it.
 */
export function debugPrint(s: VbaSession, parts: readonly PrintPart[]): void {
	const line = s.debugLine;
	if (!line) {
		for (const text of printLine(parts, s).text.split(CRLF)) s.debug.print(text);
		return;
	}
	const { text, newline } = printLine(parts, s, line.text.length);
	const lines = text.split(CRLF);
	const last = line.text + (lines[0] as string);
	for (const [i, next] of [last, ...lines.slice(1)].entries()) {
		if (i < lines.length - 1) s.debug.print(next);
		else {
			line.text = next;
			line.open = true;
		}
	}
	if (newline || line.text.length > MAX_OPEN_LINE) flushDebug(s);
}

/** Ends a line a trailing separator left open: an executor calls it when a run ends. */
export function flushDebug(s: VbaSession): void {
	const line = s.debugLine;
	if (!line?.open) return;
	const { text } = line;
	line.text = '';
	line.open = false;
	s.debug.print(text);
}

/** `Debug.Assert expr`: reports a false assertion to the sink (VBA would break into the debugger). */
export function debugAssert(s: VbaSession, ok: boolean): void {
	if (!ok) s.debug.assertFailed?.();
}
