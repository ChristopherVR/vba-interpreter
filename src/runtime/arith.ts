// Arithmetic operators ([MS-VBAL] 5.6.9.3): + - * / \ Mod ^ and unary minus, with VBA's effective
// value type tables and overflow rules. `strict` is true when neither operand has a declared type
// of Variant (typed variables, literals, typed function results): an overflow then raises error 6.
// When either operand is declared Variant the result widens to Long or Double instead.
import { letAs, scalar, toCur, toDbl, toDec, toLLng, toLng, toStr } from './coerce';
import { checkDate, DATE_MAX, DATE_MIN } from './date-serial';
import { VbaRuntimeError } from './errors';
import {
	CUR_MAX,
	CUR_MIN,
	curMul,
	decAdd,
	decDiv,
	decMul,
	decNeg,
	decSub,
	type Dec,
} from './fixed';
import { checkStringLength, type VbaLimits } from './limits';
import { EN_US, type VbaLocale } from './locale';
import {
	NULL,
	vByte,
	vCur,
	vDate,
	vDbl,
	vDec,
	vInt,
	vLLng,
	vLng,
	vSng,
	vStr,
	type Value,
} from './value';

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
const overflow = (): never => {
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
function widen(r: number, strict: boolean): Value {
	if (strict) return overflow();
	if (Number.isInteger(r) && r >= -32_768 && r <= 32_767) return vInt(r);
	if (Number.isInteger(r) && r >= -2_147_483_648 && r <= 2_147_483_647) return vLng(r);
	if (Number.isFinite(r)) return vDbl(r);
	return overflow();
}

function small(t: number, r: number, strict: boolean): Value {
	const [lo, hi] = RANGE[t] as readonly [number, number];
	if (r < lo || r > hi) return widen(r, strict);
	return t === 17 ? vByte(r) : t === 2 ? vInt(r) : vLng(r);
}

function float(t: number, r: number, strict: boolean): Value {
	if (Number.isNaN(r)) return overflow();
	if (t === 4) {
		if (Math.abs(r) > SNG_MAX) return widen(r, strict);
		return vSng(r);
	}
	if (!Number.isFinite(r)) return overflow();
	return vDbl(r);
}

function dateResult(r: number, strict: boolean): Value {
	if (r >= DATE_MIN && r <= DATE_MAX) return vDate(r);
	if (strict) return overflow();
	if (!Number.isFinite(r)) return overflow();
	return vDbl(r);
}

type Op = 'add' | 'sub' | 'mul';

function numeric(op: Op, t: number, a: Value, b: Value, strict: boolean, loc: VbaLocale): Value {
	switch (t) {
		case 17:
		case 2:
		case 3: {
			const x = toLng(a, loc);
			const y = toLng(b, loc);
			return small(t, op === 'add' ? x + y : op === 'sub' ? x - y : x * y, strict);
		}
		case 20: {
			const x = toLLng(a, loc);
			const y = toLLng(b, loc);
			const r = op === 'add' ? x + y : op === 'sub' ? x - y : x * y;
			if (r !== BigInt.asIntN(64, r)) return overflow();
			return vLLng(r);
		}
		case 4:
		case 5: {
			const x = toDbl(a, loc);
			const y = toDbl(b, loc);
			if (op === 'mul' && ((!Number.isFinite(x) && y === 0) || (!Number.isFinite(y) && x === 0)))
				return overflow();
			return float(t, op === 'add' ? x + y : op === 'sub' ? x - y : x * y, strict);
		}
		case 6: {
			const x = toCur(a, loc);
			const y = toCur(b, loc);
			const r = op === 'add' ? x + y : op === 'sub' ? x - y : curMul(x, y);
			if (r > CUR_MAX || r < CUR_MIN) return overflow();
			return vCur(r);
		}
		case 14: {
			const x = toDec(a, loc);
			const y = toDec(b, loc);
			const r: Dec = op === 'add' ? decAdd(x, y) : op === 'sub' ? decSub(x, y) : decMul(x, y);
			return vDec(r.m, r.s);
		}
		default: {
			const x = toDbl(a, loc);
			const y = toDbl(b, loc);
			return dateResult(op === 'add' ? x + y : x - y, strict);
		}
	}
}

/** `a + b`: addition, or concatenation of two strings. */
export function add(a: Value, b: Value, strict = false, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	b = scalar(b);
	if (a.vt === 8 && (b.vt === 8 || b.vt === 0)) return cat(a, b);
	if (b.vt === 8 && a.vt === 0) return cat(a, b);
	const t = binType(typing(a), typing(b));
	if (a.vt === 1 || b.vt === 1) return NULL;
	return numeric('add', t, a, b, strict, loc);
}

export function sub(a: Value, b: Value, strict = false, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	b = scalar(b);
	let t = binType(typing(a), typing(b));
	if (a.vt === 1 || b.vt === 1) return NULL;
	if (a.vt === 7 && b.vt === 7) t = 5;
	return numeric('sub', t, a, b, strict, loc);
}

export function mul(a: Value, b: Value, strict = false, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	b = scalar(b);
	const ta = typing(a);
	const tb = typing(b);
	if (a.vt === 1 || b.vt === 1) return NULL;
	let t = binType(ta, tb);
	if ((ta === 6 && (tb === 4 || tb === 5)) || (tb === 6 && (ta === 4 || ta === 5))) t = 5;
	if (t === 7) t = 5;
	return numeric('mul', t, a, b, strict, loc);
}

const INTEGRAL_OR_EMPTY = new Set([0, 2, 3, 17, 20]);

/** `a / b` ([MS-VBAL] 5.6.9.3.5). */
export function div(a: Value, b: Value, strict = false, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	b = scalar(b);
	const ta = typing(a);
	const tb = typing(b);
	if (a.vt === 1 || b.vt === 1) return NULL;
	let t = binType(ta, tb);
	if (t !== 14) {
		if (INTEGRAL_OR_EMPTY.has(ta) && INTEGRAL_OR_EMPTY.has(tb)) t = 5;
		else if ([5, 6, 7].includes(ta) || [5, 6, 7].includes(tb)) t = 5;
	}
	if (t === 14) {
		const r = decDiv(toDec(a, loc), toDec(b, loc));
		return vDec(r.m, r.s);
	}
	const x = toDbl(a, loc);
	const y = toDbl(b, loc);
	if (y === 0) {
		if (x !== 0) throw new VbaRuntimeError(11);
		const leftFloat = a.vt === 4 || a.vt === 5 || a.vt === 8 || a.vt === 7;
		throw new VbaRuntimeError(leftFloat && b.vt === 0 ? 11 : 6);
	}
	return float(t === 4 ? 4 : 5, x / y, strict);
}

/** The effective type of `\` and `Mod` ([MS-VBAL] 5.6.9.3.6). */
function intDivType(ta: number, tb: number): number {
	const floaty = (t: number): boolean => t === 4 || t === 5 || t === 6 || t === 7 || t === 14;
	if (ta === 20 || tb === 20) return 20;
	if ((ta === 17 && tb === 0) || (ta === 0 && tb === 17)) return 2;
	if (floaty(ta) || floaty(tb)) return 3;
	return binType(ta, tb);
}

function intDivide(a: Value, b: Value, strict: boolean, loc: VbaLocale, modulo: boolean): Value {
	a = scalar(a);
	b = scalar(b);
	// Strings count as Double here too, so "7" \ 2 is a Long.
	const t = intDivType(typing(a), typing(b));
	if (a.vt === 1 || b.vt === 1) return NULL;
	if (t === 20) {
		const x = toLLng(a, loc);
		const y = toLLng(b, loc);
		if (y === 0n) throw new VbaRuntimeError(11);
		const r = modulo ? x % y : x / y;
		if (r !== BigInt.asIntN(64, r)) return overflow();
		return vLLng(r);
	}
	const target = t === 17 ? 17 : t === 2 ? 2 : 3;
	const x = (letAs(target, a, loc) as { v: number }).v;
	const y = (letAs(target, b, loc) as { v: number }).v;
	if (y === 0) throw new VbaRuntimeError(11);
	const r = modulo ? x % y : Math.trunc(x / y);
	return small(target, r === 0 ? 0 : r, strict);
}

/** `a \ b`: integer division, truncating toward zero. */
export const idiv = (a: Value, b: Value, strict = false, loc: VbaLocale = EN_US): Value =>
	intDivide(a, b, strict, loc, false);

/** `a Mod b`: the remainder, with the sign of `a`; operands are rounded half to even first. */
export const mod = (a: Value, b: Value, strict = false, loc: VbaLocale = EN_US): Value =>
	intDivide(a, b, strict, loc, true);

/** `a ^ b` ([MS-VBAL] 5.6.9.3.7): always a Double. */
export function pow(a: Value, b: Value, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	b = scalar(b);
	typing(a);
	typing(b);
	if (a.vt === 1 || b.vt === 1) return NULL;
	const x = toDbl(a, loc);
	const y = toDbl(b, loc);
	if (x === 0 && y === 0) return vDbl(1);
	if (x === 0 && y < 0) throw new VbaRuntimeError(5);
	if (x < 0 && !Number.isInteger(y)) throw new VbaRuntimeError(5);
	const r = x ** y;
	if (!Number.isFinite(r)) return overflow();
	return vDbl(r);
}

/** Unary `-a` ([MS-VBAL] 5.6.9.3.1). */
export function neg(a: Value, strict = false, loc: VbaLocale = EN_US): Value {
	a = scalar(a);
	const t = typing(a);
	switch (a.vt) {
		case 1:
			return NULL;
		case 0:
			return vInt(0);
		case 20:
			if (a.v === -9_223_372_036_854_775_808n) return overflow();
			return vLLng(-a.v);
		case 6:
			if (a.v === CUR_MIN) return overflow();
			return vCur(-a.v);
		case 14: {
			const r = decNeg({ m: a.v, s: a.s });
			return vDec(r.m, r.s);
		}
		case 7:
			return dateResult(-a.v, strict);
		case 4:
			return vSng(-a.v);
		case 5:
			return vDbl(-a.v);
		case 8:
			return float(5, -toDbl(a, loc), strict);
		default: {
			const x = toLng(a, loc);
			return small(t === 17 ? 2 : t, x === 0 ? 0 : -x, strict);
		}
	}
}

/** `a & b` ([MS-VBAL] 5.6.9.4): Null only when both are Null. */
export function cat(a: Value, b: Value, loc: VbaLocale = EN_US, limits?: VbaLimits): Value {
	a = scalar(a);
	b = scalar(b);
	if (a.vt === 1 && b.vt === 1) return NULL;
	const x = catPart(a, loc);
	const y = catPart(b, loc);
	checkStringLength(x.length + y.length, limits);
	return vStr(x + y);
}

function catPart(v: Value, loc: VbaLocale): string {
	if (v.vt === 1) return '';
	if (v.vt === 10 || v.vt === 36) return mismatch();
	if (v.vt === 8192) {
		if (v.v.elemVt !== 17 || v.v.rank !== 1) return mismatch();
		return bytesToStr(v.v.values().map((x) => (x as { v: number }).v));
	}
	return toStr(v, loc);
}

/** A string from UTF-16LE bytes (a trailing odd byte is dropped), as `Byte()` to String. */
export function bytesToStr(bytes: readonly number[]): string {
	let out = '';
	for (let i = 0; i + 1 < bytes.length; i += 2)
		out += String.fromCharCode((bytes[i] ?? 0) | ((bytes[i + 1] ?? 0) << 8));
	return out;
}

/** Shared by checkDate users: re-export so executors find date range checks with the operators. */
export { checkDate };
