// The Like operator ([MS-VBAL] 5.6.9.6). Matching walks the pattern once, keeping the set of
// source positions each prefix can reach, so the work is bounded by pattern length times string
// length (no exponential backtracking) and charged against the iteration limit.
//
// Under Option Compare Text a source ß, æ, œ or þ is one character to "?" but its two letters to
// a literal or a list, which may take them one at a time ("ß" Like "s?" and "ß" Like "?" are both
// True, "ß" Like "?s" is False), as observed in Office.
import { scalar, toStr } from './coerce';
import type { CompareMode } from './compare-mode';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import {
	charge,
	compileLike,
	inList,
	type LikeElement,
	type LikePattern,
	type WorkBudget,
} from './like-pattern';
import { lowerUnit } from './text-case';
import { expansionOf } from './text-search';
import { NULL, vBool, type Value } from './value';

/**
 * The positions of a source string: a boundary before each character and, under text compare, a
 * position between the two letters of an expanded character. Position ids are in reading order.
 */
class Positions {
	/** The letter read at each position (the folded unit, or the expansion's second letter). */
	readonly letter: number[] = [];
	/** The expansion's first letter at a boundary before ß, æ, œ or þ, else -1. */
	readonly first: number[] = [];
	/** The boundary after the character a position belongs to. */
	readonly after: number[] = [];
	/** True for a position between two letters. */
	readonly inside: boolean[] = [];

	constructor(source: string, compare: CompareMode) {
		for (let i = 0; i < source.length; i++) {
			const unit = compare === 1 ? lowerUnit(source.charCodeAt(i)) : source.charCodeAt(i);
			const pair = compare === 1 ? expansionOf(unit) : undefined;
			const id = this.letter.length;
			const next = id + (pair ? 2 : 1);
			this.push(unit, pair ? pair.charCodeAt(0) : -1, next, false);
			if (pair) this.push(pair.charCodeAt(1), -1, next, true);
		}
		this.push(-1, -1, -1, false);
	}

	private push(letter: number, first: number, after: number, inside: boolean): void {
		this.letter.push(letter);
		this.first.push(first);
		this.after.push(after);
		this.inside.push(inside);
	}

	get final(): number {
		return this.letter.length - 1;
	}
}

/** The positions one element moves `p` to, as `step(to)` calls. */
function advance(e: LikeElement, at: Positions, p: number, step: (to: number) => void): void {
	if (e.kind === 'list' && e.empty) {
		step(p);
		return;
	}
	if (p === at.final) return;
	const letter = at.letter[p] as number;
	const first = at.first[p] as number;
	const after = at.after[p] as number;
	switch (e.kind) {
		case 'any':
			step(after);
			return;
		case 'digit':
			if (!at.inside[p] && first < 0 && letter >= 0x30 && letter <= 0x39) step(after);
			return;
		case 'char':
			if (first >= 0) {
				if (first === e.c) step(p + 1);
			} else if (letter === e.c) step(after);
			return;
		case 'list': {
			const unit = first >= 0 ? first : letter;
			if (inList(e, unit) !== e.negate) step(first >= 0 ? p + 1 : after);
			if (!e.negate) for (const pair of e.pairs) matchPair(pair, at, p, step);
			return;
		}
		default:
	}
}

/** A listed ß, æ, œ or þ: its two letters, from a boundary. */
function matchPair(pair: string, at: Positions, p: number, step: (to: number) => void): void {
	if (at.inside[p]) return;
	let q = p;
	for (let k = 0; k < pair.length; k++) {
		if (q === at.final) return;
		const first = at.first[q] as number;
		const unit = pair.charCodeAt(k);
		if (first >= 0) {
			if (first !== unit) return;
			q += 1;
		} else {
			if (at.letter[q] !== unit) return;
			q = at.after[q] as number;
		}
	}
	step(q);
}

/** Tests `source Like pattern` as JS strings. */
export function likeMatch(
	source: string,
	pattern: string,
	compare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): boolean {
	const budget: WorkBudget = { used: 0, max: env.limits.maxIterations };
	const compile = (): LikePattern => compileLike(pattern, compare, budget);
	const { elements, invalidAt } = env.likeCache
		? env.likeCache.lookup(pattern, compare, compile)
		: compile();
	const at = new Positions(source, compare);
	const size = at.letter.length;
	let reach = new Uint8Array(size);
	reach[0] = 1;
	for (const e of elements) {
		if (e.kind === 'star' && invalidAt !== undefined) throw new VbaRuntimeError(93);
		charge(budget, size);
		const next = new Uint8Array(size);
		let any = false;
		if (e.kind === 'star') {
			for (let p = 0; p < size; p++) {
				if (reach[p] || (p > 0 && next[p - 1])) {
					next[p] = 1;
					any = true;
				}
			}
		} else {
			const step = (to: number): void => {
				next[to] = 1;
				any = true;
			};
			for (let p = 0; p < size; p++) if (reach[p]) advance(e, at, p, step);
		}
		if (!any) return false;
		reach = next;
	}
	if (invalidAt !== undefined) {
		// The malformed element is reached: with the source used up the result is already False.
		if (reach.some((r, p) => r === 1 && p !== at.final)) throw new VbaRuntimeError(93);
		return false;
	}
	return reach[at.final] === 1;
}

/** `a Like b`: Null when either operand is Null. */
export function like(
	a: Value,
	b: Value,
	compare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	a = scalar(a);
	b = scalar(b);
	if (a.vt === 10 || b.vt === 10) throw new VbaRuntimeError(13);
	if (a.vt === 1 || b.vt === 1) return NULL;
	const text = toStr(a, env);
	const pattern = toStr(b, env);
	chargeWork(env, text.length * Math.max(1, pattern.length >> 4));
	return vBool(likeMatch(text, pattern, compare, env));
}
