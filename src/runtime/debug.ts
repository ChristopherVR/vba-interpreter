// The Debug object ([MS-VBAL] 6.1.3.2 family): Debug.Print with VBA's print-zone layout and
// Debug.Assert. Output goes to the session's sink.
import { scalar, toStr } from './coerce';
import type { VbaLocale } from './locale';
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

/** How Print writes one value: numbers get a sign space before and a space after. */
export function printValue(v: Value, loc: VbaLocale): string {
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
			const s = toStr(v, loc);
			return `${s.startsWith('-') ? '' : ' '}${s} `;
		}
		default:
			return toStr(v, loc);
	}
}

/** Lays out a Print list; `newline` is false when the list ends in a separator. */
export function printLine(
	parts: readonly PrintPart[],
	loc: VbaLocale,
): { text: string; newline: boolean } {
	let line = '';
	let newline = true;
	for (const part of parts) {
		newline = true;
		if ('value' in part) line += printValue(part.value, loc);
		else if ('sep' in part) {
			newline = false;
			if (part.sep === ',') line += ' '.repeat(ZONE - (line.length % ZONE));
		} else if ('spc' in part) line += ' '.repeat(Math.max(0, Math.min(part.spc, 1024)));
		else {
			const column =
				part.tab === undefined
					? line.length + ZONE - (line.length % ZONE) + 1
					: Math.max(1, Math.min(part.tab, 1024));
			if (column - 1 > line.length) line += ' '.repeat(column - 1 - line.length);
			newline = false;
		}
	}
	return { text: line, newline };
}

/** `Debug.Print ...`: one line per call (a trailing separator still ends the line here). */
export function debugPrint(s: VbaSession, parts: readonly PrintPart[]): void {
	s.debug.print(printLine(parts, s.locale).text);
}

/** `Debug.Assert expr`: reports a false assertion to the sink (VBA would break into the debugger). */
export function debugAssert(s: VbaSession, ok: boolean): void {
	if (!ok) s.debug.assertFailed?.();
}
