// The Debug object ([MS-VBAL] 6.1.3.2 family): Debug.Print with VBA's print-zone layout and
// Debug.Assert. Output goes to the session's sink.
import { scalar, toStr } from './coerce';
import { DEFAULT_ENV, type VbaEnv } from './env';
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

/** How Print writes one value: numbers get a sign space before and a space after. */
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
		default:
			return toStr(v, env);
	}
}

/**
 * Lays out a Print list; `newline` is false when the list ends in a separator. A `Tab(n)` to a
 * column before the current one starts a new line (CR LF in `text`), as VBA does.
 */
export function printLine(
	parts: readonly PrintPart[],
	env: VbaEnv = DEFAULT_ENV,
): { text: string; newline: boolean } {
	let text = '';
	let lineStart = 0;
	let newline = true;
	const column = (): number => text.length - lineStart;
	for (const part of parts) {
		newline = true;
		if ('value' in part) text += printValue(part.value, env);
		else if ('sep' in part) {
			newline = false;
			if (part.sep === ',') text += ' '.repeat(ZONE - (column() % ZONE));
		} else if ('spc' in part) text += ' '.repeat(Math.max(0, Math.min(part.spc, 1024)));
		else {
			const target =
				part.tab === undefined
					? column() + ZONE - (column() % ZONE)
					: Math.max(1, Math.min(part.tab, 1024)) - 1;
			if (target < column()) {
				text += CRLF;
				lineStart = text.length;
			}
			text += ' '.repeat(target - column());
			newline = false;
		}
	}
	return { text, newline };
}

/** `Debug.Print ...`: one sink line per printed line (a trailing separator still ends it here). */
export function debugPrint(s: VbaSession, parts: readonly PrintPart[]): void {
	for (const line of printLine(parts, s).text.split(CRLF)) s.debug.print(line);
}

/** `Debug.Assert expr`: reports a false assertion to the sink (VBA would break into the debugger). */
export function debugAssert(s: VbaSession, ok: boolean): void {
	if (!ok) s.debug.assertFailed?.();
}
