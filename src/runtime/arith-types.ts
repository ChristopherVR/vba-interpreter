// The effective value types of the arithmetic operators ([MS-VBAL] 5.6.9.3) and how a result is
// fitted to its type: an overflow raises error 6 when both operands are typed (`strict`), and
// widens to Long or Double when either is declared Variant.
import { isDateResult } from './date-serial';
import { VbaRuntimeError } from './errors';
import { vByte, vDate, vDbl, vInt, vLng, vSng, type Value } from './value';

const SNG_MAX = 3.4028234663852886e38;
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

const mismatch = (): never => {
	throw new VbaRuntimeError(13);
};
export const overflow = (): never => {
	throw new VbaRuntimeError(6);
};

/** The operand's type for the tables: Boolean counts as Integer, String as Double, Empty as 0. */
export function typing(v: Value): number {
	switch (v.vt) {
		case 11:
			return 2;
		case 8:
			return 5;
		case 0:
		case 1:
		case 2:
		case 3:
		case 4:
		case 5:
		case 6:
		case 7:
		case 14:
		case 17:
		case 20:
			return v.vt;
		default:
			return mismatch();
	}
}

/** The effective value type of a binary arithmetic operator ([MS-VBAL] 5.6.9.3). */
export function binType(a: number, b: number): number {
	if (a === 0 && b === 0) return 2;
	if (a === 0) return b;
	if (b === 0) return a;
	if ((a === 4 && (b === 3 || b === 20)) || (b === 4 && (a === 3 || a === 20))) return 5;
	return (RANK[a] ?? 0) >= (RANK[b] ?? 0) ? a : b;
}

const RANGE: Readonly<Record<number, readonly [number, number]>> = {
	17: [0, 255],
	2: [-32_768, 32_767],
	3: [-2_147_483_648, 2_147_483_647],
};

/** The value an overflowing result takes when an operand is declared Variant. */
export function widen(r: number, strict: boolean): Value {
	if (strict) return overflow();
	if (Number.isInteger(r) && r >= -32_768 && r <= 32_767) return vInt(r);
	if (Number.isInteger(r) && r >= -2_147_483_648 && r <= 2_147_483_647) return vLng(r);
	if (Number.isFinite(r)) return vDbl(r);
	return overflow();
}

/** A whole result in its type; there is no negative zero among integers (`-5 * 0` is 0). */
export function small(t: number, r: number, strict: boolean): Value {
	if (r === 0) r = 0;
	const [lo, hi] = RANGE[t] as readonly [number, number];
	if (r < lo || r > hi) return widen(r, strict);
	return t === 17 ? vByte(r) : t === 2 ? vInt(r) : vLng(r);
}

export function float(t: number, r: number, strict: boolean): Value {
	if (Number.isNaN(r)) return overflow();
	if (t === 4) {
		if (Math.abs(r) > SNG_MAX) return widen(r, strict);
		return vSng(r);
	}
	if (!Number.isFinite(r)) return overflow();
	return vDbl(r);
}

export function dateResult(r: number, strict: boolean): Value {
	if (isDateResult(r)) return vDate(r);
	if (strict) return overflow();
	if (!Number.isFinite(r)) return overflow();
	return vDbl(r);
}
