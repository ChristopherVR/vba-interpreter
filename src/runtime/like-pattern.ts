// Compiling a Like pattern ([MS-VBAL] 5.6.9.6): ? * # [list] [!list] [a-z]. Patterns are read in
// UTF-16 code units, as VBA does ("??" matches one emoji). Under Option Compare Text letters are
// folded one code unit at a time, ß æ œ þ in the pattern stand for their two letters, and range
// bounds compare by folded code unit ("é" is not in [a-f]; [Z-a] is an invalid range).
import type { CompareMode } from './compare-mode';
import { VbaAbort, VbaRuntimeError } from './errors';
import { lowerUnit } from './text-case';
import { expansionOf } from './text-search';

export type LikeElement =
	| { readonly kind: 'char'; readonly c: number }
	| { readonly kind: 'any' }
	| { readonly kind: 'digit' }
	| { readonly kind: 'star' }
	| LikeList;

export interface LikeList {
	readonly kind: 'list';
	readonly negate: boolean;
	/** Single code units (folded under text compare). */
	readonly units: readonly number[];
	/** Two-letter items a listed ß, æ, œ or þ stands for under text compare. */
	readonly pairs: readonly string[];
	/** Inclusive code unit ranges. */
	readonly ranges: readonly (readonly [number, number])[];
	/** `[]`: matches the empty string. */
	readonly empty: boolean;
}

export interface LikePattern {
	readonly elements: readonly LikeElement[];
	/** The index of the first malformed element (an unclosed or invalid list), if any. */
	readonly invalidAt: number | undefined;
}

const fold = (unit: number, compare: CompareMode): number =>
	compare === 1 ? lowerUnit(unit) : unit;

/** Charges `n` steps of work against the budget (the session's iteration limit). */
export interface WorkBudget {
	used: number;
	readonly max: number;
}

export function charge(budget: WorkBudget, n: number): void {
	budget.used += n;
	if (budget.used > budget.max) throw new VbaAbort('limit', 'Like pattern work limit');
}

/** Splits a pattern into elements, stopping at the first malformed one. */
export function compileLike(
	pattern: string,
	compare: CompareMode,
	budget: WorkBudget,
): LikePattern {
	charge(budget, pattern.length);
	const elements: LikeElement[] = [];
	let invalidAt: number | undefined;
	for (let i = 0; i < pattern.length; i++) {
		const c = pattern.charCodeAt(i);
		if (c === 0x3f) elements.push({ kind: 'any' });
		else if (c === 0x23) elements.push({ kind: 'digit' });
		else if (c === 0x2a) {
			if (elements.at(-1)?.kind !== 'star') elements.push({ kind: 'star' });
		} else if (c === 0x5b) {
			const close = pattern.indexOf(']', i + 1);
			const list = close < 0 ? undefined : parseList(pattern.slice(i + 1, close), compare);
			if (!list) {
				invalidAt = elements.length;
				break;
			}
			elements.push(list);
			i = close;
		} else {
			const f = fold(c, compare);
			const pair = compare === 1 ? expansionOf(f) : undefined;
			if (pair)
				for (let k = 0; k < pair.length; k++)
					elements.push({ kind: 'char', c: pair.charCodeAt(k) });
			else elements.push({ kind: 'char', c: f });
		}
	}
	return { elements, invalidAt };
}

/** Parses the inside of `[...]`; undefined when malformed, error 93 for a reversed range. */
function parseList(body: string, compare: CompareMode): LikeList | undefined {
	if (body.length === 0)
		return { kind: 'list', negate: false, units: [], pairs: [], ranges: [], empty: true };
	let i = 0;
	let negate = false;
	if (body[0] === '!' && body.length > 1) {
		negate = true;
		i = 1;
	}
	const units: number[] = [];
	const pairs: string[] = [];
	const ranges: [number, number][] = [];
	const add = (unit: number): void => {
		const f = fold(unit, compare);
		const pair = compare === 1 ? expansionOf(f) : undefined;
		if (pair) pairs.push(pair);
		else units.push(f);
	};
	if (body[i] === '-') {
		units.push(0x2d);
		i++;
	}
	while (i < body.length) {
		const c = body.charCodeAt(i);
		if (c === 0x2d) {
			if (i === body.length - 1) {
				units.push(0x2d);
				break;
			}
			return undefined;
		}
		if (body[i + 1] === '-' && i + 2 < body.length) {
			const end = body.charCodeAt(i + 2);
			if (end === 0x2d) return undefined;
			const lo = fold(c, compare);
			const hi = fold(end, compare);
			if (hi < lo) throw new VbaRuntimeError(93);
			ranges.push([lo, hi]);
			i += 3;
		} else {
			add(c);
			i++;
		}
	}
	return { kind: 'list', negate, units, pairs, ranges, empty: false };
}

/** True when one (folded) code unit is in a list, before negation. */
export function inList(list: LikeList, unit: number): boolean {
	return list.units.includes(unit) || list.ranges.some(([lo, hi]) => unit >= lo && unit <= hi);
}
