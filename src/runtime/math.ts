// VBA.Math ([MS-VBAL] 6.1.2.10) and the numeric Conversion functions Fix and Int (6.1.2.3.1.16,
// 6.1.2.3.1.18). Fix, Int, Abs and Round keep the value type of their argument.
import { scalar, toDbl, toInt, toLng } from './coerce';
import { VbaRuntimeError } from './errors';
import { CUR_MIN, decFit, decRound, decTrim, divRoundEven, pow10, roundEven } from './fixed';
import { DEFAULT_ENV, given, type VbaEnv } from './session';
import { NULL, vCur, vDate, vDbl, vDec, vInt, vLLng, vLng, vSng, type Value } from './value';

const overflow = (): never => {
	throw new VbaRuntimeError(6);
};

/** A floating result as a Double; NaN and infinities raise error 6. */
function dbl(x: number): Value {
	if (!Number.isFinite(x)) return overflow();
	return vDbl(x);
}

/** A `Double` parameter: Null raises error 94 (Let-coercion of Null). */
const unary =
	(f: (x: number) => number, check?: (x: number) => boolean) =>
	(v: Value, env: VbaEnv = DEFAULT_ENV): Value => {
		const x = toDbl(scalar(v), env.locale);
		if (check && !check(x)) throw new VbaRuntimeError(5);
		return dbl(f(x));
	};

/** The trigonometric functions refuse arguments of 2^63 and beyond (error 5). */
const TRIG_LIMIT = 2 ** 63;
const trigArg = (x: number): boolean => Math.abs(x) < TRIG_LIMIT;

export const atn = unary(Math.atan);
export const cos = unary(Math.cos, trigArg);
export const sin = unary(Math.sin, trigArg);
export const tan = unary(Math.tan, trigArg);
export const exp = unary(Math.exp);
export const log = unary(Math.log, (x) => x > 0);
export const sqr = unary(Math.sqrt, (x) => x >= 0);

/** `Sgn(number)`: -1, 0 or 1 as an Integer. */
export function sgn(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	v = scalar(v);
	if (v.vt === 6 || v.vt === 20 || v.vt === 14) return vInt(v.v < 0n ? -1 : v.v > 0n ? 1 : 0);
	const x = toDbl(v, env.locale);
	return vInt(x < 0 ? -1 : x > 0 ? 1 : 0);
}

/** `Abs(number)`, keeping the type (so Abs of the smallest Integer or Long overflows). */
export function abs(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	v = scalar(v);
	switch (v.vt) {
		case 1:
			return NULL;
		case 0:
			return vInt(0);
		case 11:
			return vInt(Math.abs(v.v ? -1 : 0));
		case 2:
			if (v.v === -32_768) return overflow();
			return vInt(Math.abs(v.v));
		case 3:
			if (v.v === -2_147_483_648) return overflow();
			return vLng(Math.abs(v.v));
		case 17:
			return v;
		case 20:
			if (v.v === -9_223_372_036_854_775_808n) return overflow();
			return vLLng(v.v < 0n ? -v.v : v.v);
		case 4:
			return vSng(Math.abs(v.v));
		case 6:
			if (v.v === CUR_MIN) return overflow();
			return vCur(v.v < 0n ? -v.v : v.v);
		case 14:
			return vDec(v.v < 0n ? -v.v : v.v, v.s);
		case 7:
			return vDate(Math.abs(v.v));
		default:
			return dbl(Math.abs(toDbl(v, env.locale)));
	}
}

type Mode = 'fix' | 'int';

function integral(mode: Mode, v: Value, env: VbaEnv): Value {
	v = scalar(v);
	const f = mode === 'fix' ? Math.trunc : Math.floor;
	switch (v.vt) {
		case 1:
			return NULL;
		case 2:
		case 3:
		case 17:
		case 20:
			return v;
		case 4:
			return vSng(f(v.v));
		case 5:
			return dbl(f(v.v));
		case 7:
			return vDate(f(v.v));
		case 8:
			return dbl(f(toDbl(v, env.locale)));
		case 6: {
			const q = v.v / 10_000n;
			const floorFix = mode === 'int' && v.v < 0n && q * 10_000n !== v.v ? q - 1n : q;
			return vCur(floorFix * 10_000n);
		}
		case 14: {
			const p = pow10(v.s);
			let q = v.v / p;
			if (mode === 'int' && v.v < 0n && q * p !== v.v) q -= 1n;
			return vDec(q, 0);
		}
		default:
			return vInt(toInt(v, env.locale));
	}
}

/** `Fix(number)`: truncates toward zero. */
export const fix = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => integral('fix', v, env);

/** `Int(number)`: rounds down. */
export const int = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => integral('int', v, env);

/**
 * Rounds a double half to even at `digits` decimals, working on its shortest decimal form (so
 * 2.675 is treated as written).
 */
export function roundDouble(x: number, digits: number): number {
	if (!Number.isFinite(x) || x === 0) return x;
	if (digits === 0) return roundEven(x);
	const scaled = x * 10 ** digits;
	if (Math.abs(scaled) > 2 ** 52) return x;
	return roundEven(scaled) / 10 ** digits;
}

/** Rounding a Single, Double or Date to more than 22 decimals is an invalid call (error 5). */
const floatDigits = (n: number): number => {
	if (n > 22) throw new VbaRuntimeError(5);
	return n;
};

/** `Round(number, [numdigitsafterdecimal])`, keeping the type of `number`. */
export function round(v: Value, digits?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	v = scalar(v);
	const n = given(digits) ? toLng(digits, env.locale) : 0;
	if (n < 0) throw new VbaRuntimeError(5);
	switch (v.vt) {
		case 1:
			return NULL;
		case 0:
			return vInt(0);
		case 2:
		case 3:
		case 17:
		case 20:
			return v;
		case 11:
			return vInt(v.v ? -1 : 0);
		case 4:
			return vSng(roundDouble(v.v, floatDigits(n)));
		case 6:
			return n >= 4 ? v : vCur(divRoundEven(v.v, pow10(4 - n)) * pow10(4 - n));
		case 14: {
			const r = decTrim(decRound({ m: v.v, s: v.s }, Math.min(n, 28)));
			const fitted = decFit(r.m, r.s);
			return vDec(fitted.m, fitted.s);
		}
		case 7:
			return vDate(roundDouble(v.v, floatDigits(n)));
		default:
			return dbl(roundDouble(toDbl(v, env.locale), floatDigits(n)));
	}
}
