// Small string helpers the string functions share: Option Compare folding, Windows-1252 code
// points (Asc/Chr) and argument decoding.
import { toLng } from './coerce';
import { VbaRuntimeError } from './errors';
import { given, type VbaEnv } from './session';
import type { Value } from './value';

/** Folds case code unit by code unit, so positions in the folded string match the source. */
export function foldCase(s: string): string {
	let out = '';
	for (const ch of s) {
		if (ch.length === 1) {
			const lower = ch.toLowerCase();
			out += lower.length === 1 ? lower : ch;
		} else out += ch;
	}
	return out;
}

/**
 * The `Compare` argument of InStr, Replace, Split, StrComp and Filter: true for text compare.
 * Omitted (or vbUseCompareOption, -1) takes the module's `Option Compare`; 2 (vbDatabaseCompare)
 * exists only in Access and raises error 5 here.
 */
export function compareMode(compare: Value | undefined, optionText: boolean, env: VbaEnv): boolean {
	if (!given(compare)) return optionText;
	const c = toLng(compare, env.locale);
	if (c === -1) return optionText;
	if (c === 0) return false;
	if (c === 1) return true;
	throw new VbaRuntimeError(5);
}

/** Windows-1252 bytes 0x80..0x9F; other bytes are Latin-1. */
const CP1252_HIGH = [
	0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
	0x0152, 0x8d, 0x017d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc,
	0x2122, 0x0161, 0x203a, 0x0153, 0x9d, 0x017e, 0x0178,
];

/** The character of an ANSI (Windows-1252) code. */
export function ansiChar(code: number): string {
	if (code >= 0x80 && code <= 0x9f) return String.fromCharCode(CP1252_HIGH[code - 0x80] as number);
	return String.fromCharCode(code);
}

/** The ANSI (Windows-1252) code of a character, or 63 ("?") when it has none. */
export function ansiCode(unit: number): number {
	if (unit < 0x80 || (unit >= 0xa0 && unit <= 0xff)) return unit;
	const index = CP1252_HIGH.indexOf(unit);
	return index >= 0 ? 0x80 + index : 63;
}

/** Text search positions agree with the source when both sides are folded the same way. */
export function prepare(s: string, text: boolean): string {
	return text ? foldCase(s) : s;
}
