// Arithmetic operators ([MS-VBAL] 5.6.9.3): + - * / \ Mod ^ and unary minus. `strict` is true
// when neither operand is declared Variant (typed variables, literals, typed function results): an
// overflow then raises error 6; otherwise the result widens to Long or Double (arith-types.ts).
// Every operator takes the environment last.
import { dateResult, float, small, binType, typing, overflow } from './arith-types';
import { letAs, scalar, toCur, toDbl, toDec, toLLng, toLng } from './coerce';
import { cat } from './concat';
import { checkDate } from './date-serial';
import { DEFAULT_ENV, type VbaEnv } from './env';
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
import { NULL, vCur, vDbl, vDec, vInt, vLLng, vSng, type Value } from './value';

export { binType, typing } from './arith-types';
export { bytesToStr, cat } from './concat';

type Op = 'add' | 'sub' | 'mul';

function numeric(op: Op, t: number, a: Value, b: Value, strict: boolean, env: VbaEnv): Value {
	switch (t) {
		case 17:
		case 2:
		case 3: {
			const x = toLng(a, env);
			const y = toLng(b, env);
			return small(t, op === 'add' ? x + y : op === 'sub' ? x - y : x * y, strict);
		}
		case 20: {
			const x = toLLng(a, env);
			const y = toLLng(b, env);
			const r = op === 'add' ? x + y : op === 'sub' ? x - y : x * y;
			if (r !== BigInt.asIntN(64, r)) return overflow();
			return vLLng(r);
		}
		case 4:
		case 5: {
			const x = toDbl(a, env);
			const y = toDbl(b, env);
			if (op === 'mul' && ((!Number.isFinite(x) && y === 0) || (!Number.isFinite(y) && x === 0)))
				return overflow();
			return float(t, op === 'add' ? x + y : op === 'sub' ? x - y : x * y, strict);
		}
		case 6: {
			const x = toCur(a, env);
			const y = toCur(b, env);
			const r = op === 'add' ? x + y : op === 'sub' ? x - y : curMul(x, y);
			if (r > CUR_MAX || r < CUR_MIN) return overflow();
			return vCur(r);
		}
		case 14: {
			const x = toDec(a, env);
			const y = toDec(b, env);
			const r: Dec = op === 'add' ? decAdd(x, y) : op === 'sub' ? decSub(x, y) : decMul(x, y);
			return vDec(r.m, r.s);
		}
		default: {
			const x = toDbl(a, env);
			const y = toDbl(b, env);
			return dateResult(op === 'add' ? x + y : x - y, strict);
		}
	}
}

/** `a + b`: addition, or concatenation of two strings. */
export function add(a: Value, b: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value {
	a = scalar(a);
	b = scalar(b);
	if ((a.vt === 8 && (b.vt === 8 || b.vt === 0)) || (b.vt === 8 && a.vt === 0))
		return cat(a, b, env);
	const t = binType(typing(a), typing(b));
	if (a.vt === 1 || b.vt === 1) return NULL;
	return numeric('add', t, a, b, strict, env);
}

/** `a - b`: subtraction. Null if either operand is Null; two Dates give a Double. */
export function sub(a: Value, b: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value {
	a = scalar(a);
	b = scalar(b);
	let t = binType(typing(a), typing(b));
	if (a.vt === 1 || b.vt === 1) return NULL;
	if (a.vt === 7 && b.vt === 7) t = 5;
	return numeric('sub', t, a, b, strict, env);
}

/** `a * b`: multiplication. Null if either operand is Null. */
export function mul(a: Value, b: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value {
	a = scalar(a);
	b = scalar(b);
	const ta = typing(a);
	const tb = typing(b);
	if (a.vt === 1 || b.vt === 1) return NULL;
	let t = binType(ta, tb);
	if ((ta === 6 && (tb === 4 || tb === 5)) || (tb === 6 && (ta === 4 || ta === 5))) t = 5;
	if (t === 7) t = 5;
	return numeric('mul', t, a, b, strict, env);
}

const INTEGRAL_OR_EMPTY = new Set([0, 2, 3, 17, 20]);

/** `a / b` ([MS-VBAL] 5.6.9.3.5). */
export function div(a: Value, b: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value {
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
		const r = decDiv(toDec(a, env), toDec(b, env));
		return vDec(r.m, r.s);
	}
	const x = toDbl(a, env);
	const y = toDbl(b, env);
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

function intDivide(a: Value, b: Value, strict: boolean, env: VbaEnv, modulo: boolean): Value {
	a = scalar(a);
	b = scalar(b);
	// Strings count as Double here too, so "7" \ 2 is a Long.
	const t = intDivType(typing(a), typing(b));
	if (a.vt === 1 || b.vt === 1) return NULL;
	if (t === 20) {
		const x = toLLng(a, env);
		const y = toLLng(b, env);
		if (y === 0n) throw new VbaRuntimeError(11);
		const r = modulo ? x % y : x / y;
		if (r !== BigInt.asIntN(64, r)) return overflow();
		return vLLng(r);
	}
	const target = t === 17 ? 17 : t === 2 ? 2 : 3;
	const x = (letAs(target, a, env) as { v: number }).v;
	const y = (letAs(target, b, env) as { v: number }).v;
	if (y === 0) throw new VbaRuntimeError(11);
	const r = modulo ? x % y : Math.trunc(x / y);
	return small(target, r === 0 ? 0 : r, strict);
}

/** `a \ b`: integer division, truncating toward zero. */
export const idiv = (a: Value, b: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value =>
	intDivide(a, b, strict, env, false);

/** `a Mod b`: the remainder, with the sign of `a`; operands are rounded half to even first. */
export const mod = (a: Value, b: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value =>
	intDivide(a, b, strict, env, true);

/** `a ^ b` ([MS-VBAL] 5.6.9.3.7): always a Double. */
export function pow(a: Value, b: Value, env: VbaEnv = DEFAULT_ENV): Value {
	a = scalar(a);
	b = scalar(b);
	typing(a);
	typing(b);
	if (a.vt === 1 || b.vt === 1) return NULL;
	const x = toDbl(a, env);
	const y = toDbl(b, env);
	if (x === 0 && y === 0) return vDbl(1);
	if (x === 0 && y < 0) throw new VbaRuntimeError(5);
	if (x < 0 && !Number.isInteger(y)) throw new VbaRuntimeError(5);
	const r = x ** y;
	if (!Number.isFinite(r)) return overflow();
	return vDbl(r);
}

/** Unary `-a` ([MS-VBAL] 5.6.9.3.1). */
export function neg(a: Value, strict = false, env: VbaEnv = DEFAULT_ENV): Value {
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
			return float(5, -toDbl(a, env), strict);
		default: {
			const x = toLng(a, env);
			return small(t === 17 ? 2 : t, x === 0 ? 0 : -x, strict);
		}
	}
}

/** Shared by checkDate users: re-export so executors find date range checks with the operators. */
export { checkDate };
