// Relational operators ([MS-VBAL] 5.6.9.5). `mode` is a bit set: `CMP_TEXT` for Option Compare
// Text, `CMP_TYPED` when at least one operand has a declared type other than Variant. Without
// CMP_TYPED (both operands Variants) a number is always less than a string, as VBA specifies;
// with it the string is converted to the other operand's type.
import { scalar, toBool, toCur, toDate, toDbl, toDec, toLLng, toSng, toStr } from './coerce';
import { VbaRuntimeError } from './errors';
import { decCmp } from './fixed';
import { EN_US, type VbaLocale } from './locale';
import { NULL, vBool, type Value } from './value';

export const CMP_TEXT = 1;
export const CMP_TYPED = 2;

const collators = new Map<string, Intl.Collator>();

/** Case-insensitive comparison under the locale's collation (Option Compare Text). */
export function textCompare(a: string, b: string, loc: VbaLocale = EN_US): number {
	let c = collators.get(loc.tag);
	if (!c) {
		c = new Intl.Collator(loc.tag, { sensitivity: 'accent', ignorePunctuation: false });
		collators.set(loc.tag, c);
	}
	const r = c.compare(a, b);
	return r < 0 ? -1 : r > 0 ? 1 : 0;
}

/** Binary comparison: UTF-16 code units in order, the longer string greater. */
export function binaryCompare(a: string, b: string): number {
	return a < b ? -1 : a > b ? 1 : 0;
}

/** Compares two strings with the given Option Compare mode. */
export const strCompare = (a: string, b: string, text: boolean, loc: VbaLocale = EN_US): number =>
	text ? textCompare(a, b, loc) : binaryCompare(a, b);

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

const sign = (x: number | bigint): number => (x < 0 ? -1 : x > 0 ? 1 : 0);

/**
 * Compares two values: -1, 0 or 1, or `null` when either is Null. Arrays, UDTs and an Error
 * against a non-Error raise error 13.
 */
export function cmp(a: Value, b: Value, mode = 0, loc: VbaLocale = EN_US): number | null {
	a = scalar(a);
	b = scalar(b);
	const bad = (v: Value): boolean => v.vt === 8192 || v.vt === 36;
	if (bad(a) || bad(b)) throw new VbaRuntimeError(13);
	if (a.vt === 10 || b.vt === 10) {
		if (a.vt !== 10 || b.vt !== 10) throw new VbaRuntimeError(13);
		return sign(a.v - b.v);
	}
	if (a.vt === 1 || b.vt === 1) return null;
	const text = (mode & CMP_TEXT) !== 0;
	// Strings (Empty reads as "") compare as strings.
	if ((a.vt === 8 || a.vt === 0) && (b.vt === 8 || b.vt === 0) && (a.vt === 8 || b.vt === 8)) {
		return strCompare(toStr(a, loc), toStr(b, loc), text, loc);
	}
	if ((mode & CMP_TYPED) === 0) {
		if (a.vt === 8 && OTHER.has(b.vt)) return 1;
		if (b.vt === 8 && OTHER.has(a.vt)) return -1;
	}
	if (a.vt === 11 && (b.vt === 11 || b.vt === 8))
		return sign(Number(toBool(a, loc)) * -1 - Number(toBool(b, loc)) * -1);
	if (b.vt === 11 && a.vt === 8) return sign(-Number(toBool(a, loc)) + Number(toBool(b, loc)));
	const ta = a.vt === 11 ? 2 : a.vt === 8 ? 0 : a.vt;
	const tb = b.vt === 11 ? 2 : b.vt === 8 ? 0 : b.vt;
	// A string takes the other operand's type ("String or Empty" rows of the table).
	const t = a.vt === 8 && b.vt === 8 ? 5 : effective(ta, tb);
	switch (t) {
		case 20:
			return sign(toLLng(a, loc) - toLLng(b, loc));
		case 4:
			return sign(num(toSng(a, loc)) - num(toSng(b, loc)));
		case 6:
			return sign(toCur(a, loc) - toCur(b, loc));
		case 7: {
			const x = toDate(a, loc);
			const y = toDate(b, loc);
			return sign(x - y);
		}
		case 14:
			return decCmp(toDec(a, loc), toDec(b, loc));
		default: {
			const x = num(toDbl(a, loc));
			const y = num(toDbl(b, loc));
			return x < y ? -1 : x > y ? 1 : 0;
		}
	}
}

const rel =
	(test: (c: number) => boolean) =>
	(a: Value, b: Value, mode = 0, loc: VbaLocale = EN_US): Value => {
		const c = cmp(a, b, mode, loc);
		return c === null ? NULL : vBool(test(c));
	};

export const eq = rel((c) => c === 0);
export const ne = rel((c) => c !== 0);
export const lt = rel((c) => c < 0);
export const le = rel((c) => c <= 0);
export const gt = rel((c) => c > 0);
export const ge = rel((c) => c >= 0);
