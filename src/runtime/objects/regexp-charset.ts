// Sets of UTF-16 code units for VBScript.RegExp: the class escapes as VBScript defines them, and
// the JavaScript character class that matches the same set. \d and \w are ASCII as in
// JavaScript, but \s is only space, tab, line feed, carriage return, vertical tab and form feed
// (Excel: no-break space, U+2028 and the other Unicode spaces are not \s), and "." matches
// everything except a line feed (a carriage return, U+2028 and U+2029 included).
import { foldedUnits } from './regexp-fold';

/** An inclusive range of code units. */
export type Range = readonly [number, number];

/** Sorts and merges ranges. */
export function rangeSet(parts: readonly Range[]): Range[] {
	const sorted = [...parts].sort((a, b) => a[0] - b[0]);
	const out: [number, number][] = [];
	for (const [lo, hi] of sorted) {
		const last = out[out.length - 1];
		if (last && lo <= last[1] + 1) last[1] = Math.max(last[1], hi);
		else out.push([lo, hi]);
	}
	return out;
}

/** The code units a set of ranges leaves out. */
export function complement(ranges: readonly Range[]): Range[] {
	const out: Range[] = [];
	let next = 0;
	for (const [lo, hi] of rangeSet(ranges)) {
		if (lo > next) out.push([next, lo - 1]);
		next = hi + 1;
	}
	if (next <= 0xffff) out.push([next, 0xffff]);
	return out;
}

const DIGIT: readonly Range[] = [[0x30, 0x39]];
const WORD: readonly Range[] = [
	[0x30, 0x39],
	[0x41, 0x5a],
	[0x5f, 0x5f],
	[0x61, 0x7a],
];
const SPACE: readonly Range[] = [
	[0x09, 0x0d],
	[0x20, 0x20],
];

/** \d, \w, \s and their negations, as ranges. */
export const CLASS_ESCAPES: Readonly<Record<string, readonly Range[]>> = {
	d: DIGIT,
	D: complement(DIGIT),
	w: WORD,
	W: complement(WORD),
	s: SPACE,
	S: complement(SPACE),
};

function contains(ranges: readonly Range[], unit: number): boolean {
	let lo = 0;
	let hi = ranges.length - 1;
	while (lo <= hi) {
		const mid = (lo + hi) >> 1;
		const [a, b] = ranges[mid] as Range;
		if (unit < a) hi = mid - 1;
		else if (unit > b) lo = mid + 1;
		else return true;
	}
	return false;
}

/**
 * A set for matching against case-folded text: the set plus the fold of each of its members.
 * Folded text holds only folds, so a folded unit is in the result exactly when some member of
 * the set folds to it.
 */
export function withFolds(ranges: readonly Range[]): Range[] {
	const extra: Range[] = [];
	for (const [from, to] of foldedUnits()) if (contains(ranges, from)) extra.push([to, to]);
	return extra.length === 0 ? [...ranges] : rangeSet([...ranges, ...extra]);
}

const hex4 = (u: number): string => `\\u${u.toString(16).padStart(4, '0')}`;

/** A code unit as JavaScript pattern source: letters and digits as they are, others escaped. */
export const unitSource = (u: number): string =>
	(u >= 0x30 && u <= 0x39) || (u >= 0x41 && u <= 0x5a) || (u >= 0x61 && u <= 0x7a)
		? String.fromCharCode(u)
		: hex4(u);

/** A JavaScript character class for a set ("[]" matches nothing, "[^]" everything). */
export function classSource(ranges: readonly Range[], negated: boolean): string {
	let body = '';
	for (const [lo, hi] of ranges) body += lo === hi ? hex4(lo) : `${hex4(lo)}-${hex4(hi)}`;
	return `[${negated ? '^' : ''}${body}]`;
}
