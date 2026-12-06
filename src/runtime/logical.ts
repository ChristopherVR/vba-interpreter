// Logical (bitwise) operators ([MS-VBAL] 5.6.9.8): Not And Or Xor Eqv Imp, with Null handled as
// VBA's three-valued logic. Booleans stay Boolean; other operands work on Byte, Integer, Long or
// LongLong bit patterns.
import { scalar, toBool, toInt, toLLng, toLng } from './coerce';
import { VbaRuntimeError } from './errors';
import { EN_US, type VbaLocale } from './locale';
import { NULL, vBool, vByte, vInt, vLLng, vLng, type Value } from './value';

/** The effective type of a binary logical operator: 11 Boolean, 17 Byte, 2 Integer, 3 Long, 20 LongLong. */
function logicalType(a: Value, b: Value): number {
	const t = (v: Value): number => {
		if (v.vt === 8192 || v.vt === 36 || v.vt === 10) throw new VbaRuntimeError(13);
		return v.vt;
	};
	let x = t(a);
	let y = t(b);
	if (x === 1) x = y;
	if (y === 1) y = x;
	if (x === 1 && y === 1) return 1;
	if (x === 20 || y === 20) return 20;
	if (x === 11 && y === 11) return 11;
	if (x === 17 && y === 17) return 17;
	const small = (z: number): boolean => z === 0 || z === 2 || z === 11 || z === 17;
	if (small(x) && small(y)) return 2;
	return 3;
}

/** A value's bits as a bigint in the effective type (Null is undefined). */
function bits(v: Value, t: number, loc: VbaLocale): bigint | undefined {
	if (v.vt === 1) return undefined;
	if (t === 20) return toLLng(v, loc);
	if (t === 11 || t === 2) return BigInt(toInt(v, loc));
	if (t === 17) return BigInt(toLng(v, loc));
	return BigInt(toLng(v, loc));
}

/** All bits set in the type: True, -1, 255 for Byte. */
const allOnes = (x: bigint, t: number): boolean => (t === 17 ? x === 255n : x === -1n);

function wrap(x: bigint, t: number): Value {
	switch (t) {
		case 11:
			return vBool(x !== 0n);
		case 17:
			return vByte(Number(BigInt.asUintN(8, x)));
		case 2:
			return vInt(Number(BigInt.asIntN(16, x)));
		case 3:
			return vLng(Number(BigInt.asIntN(32, x)));
		default:
			return vLLng(BigInt.asIntN(64, x));
	}
}

type Rule = (x: bigint | undefined, y: bigint | undefined, t: number) => bigint | undefined;

function binary(rule: Rule) {
	return (a: Value, b: Value, loc: VbaLocale = EN_US): Value => {
		a = scalar(a);
		b = scalar(b);
		const t = logicalType(a, b);
		if (t === 1) return NULL;
		const r = rule(bits(a, t, loc), bits(b, t, loc), t);
		return r === undefined ? NULL : wrap(r, t);
	};
}

export const and = binary((x, y) => {
	if (x !== undefined && y !== undefined) return x & y;
	const known = x ?? y;
	return known === 0n ? 0n : undefined;
});

export const or = binary((x, y) => {
	if (x !== undefined && y !== undefined) return x | y;
	const known = (x ?? y) as bigint;
	return known === 0n ? undefined : known;
});

export const xor = binary((x, y) => (x !== undefined && y !== undefined ? x ^ y : undefined));

export const eqv = binary((x, y) => (x !== undefined && y !== undefined ? ~(x ^ y) : undefined));

export const imp = binary((x, y, t) => {
	if (x !== undefined && y !== undefined) return ~x | y;
	if (x === undefined && y !== undefined) return allOnes(y, t) ? y : undefined;
	if (x !== undefined) return x === 0n ? -1n : undefined;
	return undefined;
});

/** `Not a`. */
export function not(a: Value, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	switch (a.vt) {
		case 1:
			return NULL;
		case 11:
			return vBool(!a.v);
		case 17:
			return vByte(255 - a.v);
		case 0:
			return vInt(-1);
		case 2:
			return vInt(~a.v);
		case 20:
			return vLLng(~a.v);
		case 8192:
		case 36:
		case 10:
			throw new VbaRuntimeError(13);
		default:
			return vLng(~toLng(a, loc));
	}
}

/**
 * The truth of an `If`, `While` or `Until` condition. Null counts as False (VBA takes the Else
 * branch); anything that does not convert raises error 13.
 */
export function cond(v: Value, loc: VbaLocale = EN_US): boolean {
	v = scalar(v);
	if (v.vt === 1) return false;
	if (v.vt === 10 || v.vt === 8192 || v.vt === 36) throw new VbaRuntimeError(13);
	return toBool(v, loc);
}
