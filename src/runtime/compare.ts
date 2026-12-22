// Relational operators ([MS-VBAL] 5.6.9.5). `compare` is the module's Option Compare
// (BINARY_COMPARE or TEXT_COMPARE). `typed` tells how the declared types of the operands settle a
// number against a string (see ComparisonTyping).
import { byteAt, byteLength } from './binary-string';
import { scalar, toBool, toCur, toDate, toDbl, toDec, toLLng, toSng, toStr } from './coerce';
import { foldTurkic, type CompareMode, type SearchMode } from './compare-mode';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { decCmp } from './fixed';
import { textCompare } from './text-collate';
import { EMPTY_STR, NULL, vBool, type Value, type VStr } from './value';

export { textCompare } from './text-collate';
export { BINARY_COMPARE, TEXT_COMPARE, compareArg, type CompareMode } from './compare-mode';

/** Binary comparison: UTF-16 code units in order, the longer string greater. */
export function binaryCompare(a: string, b: string): -1 | 0 | 1 {
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Compares two strings under a compare mode: -1, 0 or 1. */
export const strCompare = (a: string, b: string, compare: CompareMode = 0): -1 | 0 | 1 =>
	compare === 1 ? textCompare(a, b) : binaryCompare(a, b);

/** Binary mode compares full units, then any last common byte, then byte lengths. */
export function compareStrings(a: VStr, b: VStr, mode: SearchMode): -1 | 0 | 1 {
	if (mode === 'turkic') return textCompare(foldTurkic(a.v), foldTurkic(b.v));
	if (mode || (a.tailByte === undefined && b.tailByte === undefined))
		return strCompare(a.v, b.v, mode);
	const size = Math.min(byteLength(a), byteLength(b));
	const units = Math.floor(size / 2);
	const prefix = binaryCompare(a.v.slice(0, units), b.v.slice(0, units));
	if (prefix) return prefix;
	if (size % 2) {
		const delta = byteAt(a, size - 1) - byteAt(b, size - 1);
		if (delta) return sign(delta);
	}
	return sign(byteLength(a) - byteLength(b));
}

/**
 * How the declared types of two compared expressions decide between numbers and text:
 * - `false`: both are Variants, so a number is always less than a string.
 * - `'string'`: one is a String and the other a Variant, so the two compare as text.
 * - `'literal'`: one is a numeric literal or constant and the other a Variant, so numeric text
 *   compares as a number and any other text is greater than the number.
 * - `true`: a string is converted to the type of the other operand (error 13 when it cannot be).
 */
export type ComparisonTyping = boolean | 'string' | 'literal';

const RANK: Readonly<Record<number, number>> = {
	17: 1,
	2: 2,
	3: 3,
	20: 4,
	4: 5,
	5: 6,
	6: 7,
	7: 8,
	14: 9,
};
/** Numbers, dates and Booleans: as Variants they always sort before strings. */
const OTHER = new Set([2, 3, 4, 5, 6, 7, 11, 14, 17, 20]);

function effective(a: number, b: number): number {
	if (a === 0 && b === 0) return 2;
	if (a === 0) return b;
	if (b === 0) return a;
	if ((a === 4 && (b === 3 || b === 20)) || (b === 4 && (a === 3 || a === 20))) return 5;
	// Single against Double compares as Single.
	if ((a === 4 && b === 5) || (a === 5 && b === 4)) return 4;
	return (RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b;
}

function num(x: number): number {
	if (Number.isNaN(x)) throw new VbaRuntimeError(6);
	return x;
}

const sign = (x: number | bigint): -1 | 0 | 1 => (x < 0 ? -1 : x > 0 ? 1 : 0);

const isContainer = (v: Value): boolean => v.vt === 8192 || v.vt === 36;

function asDouble(a: Value, b: Value, env: VbaEnv): -1 | 0 | 1 {
	const x = num(toDbl(a, env));
	const y = num(toDbl(b, env));
	return x < y ? -1 : x > y ? 1 : 0;
}

function compareAs(t: number, a: Value, b: Value, env: VbaEnv): -1 | 0 | 1 {
	switch (t) {
		case 20:
			return sign(toLLng(a, env) - toLLng(b, env));
		case 4:
			return sign(num(toSng(a, env)) - num(toSng(b, env)));
		case 6:
			return sign(toCur(a, env) - toCur(b, env));
		case 7:
			return sign(toDate(a, env, true) - toDate(b, env, true));
		case 14:
			return sign(decCmp(toDec(a, env), toDec(b, env)));
		default:
			return asDouble(a, b, env);
	}
}

const asText = (v: Value, env: VbaEnv): VStr => (v.vt === 8 ? v : { vt: 8, v: toStr(v, env) });

/** Text in a Variant against a numeric literal: as numbers, or the text greater when it is none. */
function withLiteral(a: Value, b: Value, env: VbaEnv): -1 | 0 | 1 {
	try {
		return cmp(a, b, 0, true, env) as -1 | 0 | 1;
	} catch (e) {
		if (!(e instanceof VbaRuntimeError) || (e.number !== 13 && e.number !== 6)) throw e;
		return a.vt === 8 ? 1 : -1;
	}
}

/**
 * Compares two values: -1, 0 or 1, or `null` when either is Null. Arrays, UDTs and an Error
 * against a non-Error raise error 13. When the comparison type cannot hold a number operand
 * (CCur(1) < 1E+20, #1/1/2000# < 1E+10), the two compare as Doubles, as Office does; a String
 * operand that does not fit still raises its error.
 */
export function cmp(
	a: Value,
	b: Value,
	compare: CompareMode = 0,
	typed: ComparisonTyping = false,
	env: VbaEnv = DEFAULT_ENV,
): -1 | 0 | 1 | null {
	a = scalar(a);
	b = scalar(b);
	if (isContainer(a) || isContainer(b)) throw new VbaRuntimeError(13);
	if (a.vt === 10 || b.vt === 10) {
		if (a.vt !== 10 || b.vt !== 10) throw new VbaRuntimeError(13);
		return sign(a.v - b.v);
	}
	if (a.vt === 1 || b.vt === 1) return null;
	// Strings (Empty reads as "") compare as strings.
	if ((a.vt === 8 || a.vt === 0) && (b.vt === 8 || b.vt === 0) && (a.vt === 8 || b.vt === 8)) {
		return compareStrings(a.vt === 8 ? a : EMPTY_STR, b.vt === 8 ? b : EMPTY_STR, compare);
	}
	if (!typed) {
		if (a.vt === 8 && OTHER.has(b.vt)) return 1;
		if (b.vt === 8 && OTHER.has(a.vt)) return -1;
	}
	if ((a.vt === 8) !== (b.vt === 8)) {
		if (typed === 'string') return compareStrings(asText(a, env), asText(b, env), compare);
		if (typed === 'literal') return withLiteral(a, b, env);
	}
	if ((a.vt === 11 && (b.vt === 11 || b.vt === 8)) || (b.vt === 11 && a.vt === 8))
		return sign(Number(toBool(b, env)) - Number(toBool(a, env)));
	const ta = a.vt === 11 ? 2 : a.vt === 8 ? 0 : a.vt;
	const tb = b.vt === 11 ? 2 : b.vt === 8 ? 0 : b.vt;
	// A string takes the other operand's type ("String or Empty" rows of the table).
	const t = a.vt === 8 && b.vt === 8 ? 5 : effective(ta, tb);
	if (t !== 6 && t !== 7 && t !== 14) return compareAs(t, a, b, env);
	try {
		return compareAs(t, a, b, env);
	} catch (e) {
		if (!(e instanceof VbaRuntimeError) || e.number !== 6 || a.vt === 8 || b.vt === 8) throw e;
		return asDouble(a, b, env);
	}
}

const rel =
	(test: (c: number) => boolean) =>
	(
		a: Value,
		b: Value,
		compare: CompareMode = 0,
		typed: ComparisonTyping = false,
		env: VbaEnv = DEFAULT_ENV,
	): Value => {
		const c = cmp(a, b, compare, typed, env);
		return c === null ? NULL : vBool(test(c));
	};

/**
 * `a = b`: a Boolean, or Null when either operand is Null. `compare` is the module's Option
 * Compare and `typed` says what the declared types of the operands ask for (see
 * {@link ComparisonTyping}).
 */
export const eq = rel((c) => c === 0);
/** `a <> b`, with the arguments of {@link eq}. */
export const ne = rel((c) => c !== 0);
/** `a < b`, with the arguments of {@link eq}. */
export const lt = rel((c) => c < 0);
/** `a <= b`, with the arguments of {@link eq}. */
export const le = rel((c) => c <= 0);
/** `a > b`, with the arguments of {@link eq}. */
export const gt = rel((c) => c > 0);
/** `a >= b`, with the arguments of {@link eq}. */
export const ge = rel((c) => c >= 0);
