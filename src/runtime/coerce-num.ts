// Let-coercion to the numeric types ([MS-VBAL] 5.5.1.2.1-2): Byte, Integer, Long, LongLong,
// Single, Double, Currency and Decimal, from any value. Integers round half to even; out of range
// raises error 6, a value of the wrong kind error 13, Null error 94.
import { DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import {
	CUR_MAX,
	CUR_MIN,
	curFromNumber,
	curToDec,
	curToNumber,
	decFit,
	decFromNumber,
	decToCur,
	decToNumber,
	digitCount,
	divRoundEven,
	pow10,
	roundEven,
	type Dec,
} from './fixed';
import {
	DOUBLE_ORDER,
	parseNum,
	parsedToNumber,
	radixFor,
	radixSigned,
	type ParsedNum,
} from './numparse';
import { scalar } from './scalar';
import type { Value } from './value';

const mismatch = (): never => {
	throw new VbaRuntimeError(13);
};
const overflow = (): never => {
	throw new VbaRuntimeError(6);
};
const nullUse = (): never => {
	throw new VbaRuntimeError(94);
};

/**
 * The most integer digits each destination's parser accepts, whatever the value: Office raises 6
 * for CLng("0E10") although it is zero (office-capture/expected/text.json). Integer and Byte
 * parse as Long.
 */
const ORDER_LONG = 10;
const ORDER_LONGLONG = 19;
const ORDER_CURRENCY = 15;
const ORDER_DECIMAL = 29;

/** Parses a string for a numeric destination; `float` destinations report wide hex as overflow. */
function parsed(s: string, env: VbaEnv, maxOrder: number, float = false): ParsedNum {
	const p = parseNum(s, env.locale) ?? mismatch();
	if (p.radixOverflow) return float ? overflow() : mismatch();
	if (p.order > maxOrder) overflow();
	return p;
}

/** A parsed number rounded half to even to an integer (its order was checked by `parsed`). */
function parsedToInteger(p: ParsedNum): bigint {
	if (p.s <= 0) return p.m * pow10(-p.s);
	if (p.s > digitCount(p.m) + 1) return 0n;
	return divRoundEven(p.m, pow10(p.s));
}

/** Any value as an integer (half to even) within [min, max], else error 6. */
export function toBigInt(
	v: Value,
	min: bigint,
	max: bigint,
	env: VbaEnv = DEFAULT_ENV,
	maxOrder = ORDER_LONGLONG,
): bigint {
	let r: bigint;
	switch (v.vt) {
		case 0:
			return 0n;
		case 1:
			return nullUse();
		case 11:
			r = v.v ? -1n : 0n;
			break;
		case 2:
		case 3:
		case 17:
			r = BigInt(v.v);
			break;
		case 20:
			r = v.v;
			break;
		case 4:
		case 5:
		case 7: {
			if (!Number.isFinite(v.v) || Math.abs(v.v) > 1e19) overflow();
			r = BigInt(roundEven(v.v));
			break;
		}
		case 6:
			r = divRoundEven(v.v, 10_000n);
			break;
		case 14:
			r = divRoundEven(v.v, pow10(v.s));
			break;
		case 8: {
			const p = parsed(v.v, env, maxOrder);
			if (p.radix) return radixFor(p.m, min, max) ?? overflow();
			r = parsedToInteger(p);
			break;
		}
		case 9:
			return toBigInt(scalar(v), min, max, env, maxOrder);
		default:
			return mismatch();
	}
	if (r < min || r > max) overflow();
	return r;
}

function toSmallInt(v: Value, min: number, max: number, env: VbaEnv): number {
	if (v.vt === 2 || v.vt === 3 || v.vt === 17) {
		if (v.v < min || v.v > max) overflow();
		return v.v;
	}
	if (v.vt === 5 || v.vt === 4) {
		const x = v.v;
		if (!Number.isFinite(x)) overflow();
		const r = roundEven(x);
		if (r < min || r > max) overflow();
		return r;
	}
	if (v.vt === 11) return v.v ? (min === 0 ? 255 : -1) : 0;
	return Number(toBigInt(v, BigInt(min), BigInt(max), env, ORDER_LONG));
}

/** Let-coercion to Integer (half to even); error 6 outside -32768 to 32767. */
export const toInt = (v: Value, env: VbaEnv = DEFAULT_ENV): number =>
	toSmallInt(v, -32_768, 32_767, env);
/** Let-coercion to Long (half to even); error 6 outside the 32-bit signed range. */
export const toLng = (v: Value, env: VbaEnv = DEFAULT_ENV): number =>
	toSmallInt(v, -2_147_483_648, 2_147_483_647, env);
/** Let-coercion to Byte (half to even); error 6 outside 0 to 255. True is 255. */
export const toByte = (v: Value, env: VbaEnv = DEFAULT_ENV): number => toSmallInt(v, 0, 255, env);
/** Let-coercion to LongLong (half to even); error 6 outside the 64-bit signed range. */
export const toLLng = (v: Value, env: VbaEnv = DEFAULT_ENV): bigint =>
	toBigInt(v, -9_223_372_036_854_775_808n, 9_223_372_036_854_775_807n, env);

const SNG_MAX = 3.4028234663852886e38;

/**
 * Let-coercion to Double: True is -1, Empty 0, a String is parsed with the locale's settings.
 * Null raises error 94, a value of the wrong kind error 13, a String out of range error 6.
 */
export function toDbl(v: Value, env: VbaEnv = DEFAULT_ENV): number {
	switch (v.vt) {
		case 0:
			return 0;
		case 1:
			return nullUse();
		case 11:
			return v.v ? -1 : 0;
		case 2:
		case 3:
		case 4:
		case 5:
		case 7:
		case 17:
			return v.v;
		case 20:
			return Number(v.v);
		case 6:
			return curToNumber(v.v);
		case 14:
			return decToNumber({ m: v.v, s: v.s });
		case 8: {
			const x = parsedToNumber(parsed(v.v, env, DOUBLE_ORDER, true));
			if (!Number.isFinite(x)) overflow();
			return x;
		}
		case 9:
			return toDbl(scalar(v), env);
		default:
			return mismatch();
	}
}

/** Let-coercion to Single, as {@link toDbl} then rounded; error 6 out of Single range. */
export function toSng(v: Value, env: VbaEnv = DEFAULT_ENV): number {
	const x = toDbl(v, env);
	if (Number.isFinite(x) && Math.abs(x) > SNG_MAX) overflow();
	return Math.fround(x);
}

/** A parsed number for Currency and Decimal: `&H`/`&O` text read as signed 32 or 64 bits. */
function signedParsed(s: string, env: VbaEnv, maxOrder: number): ParsedNum {
	const p = parsed(s, env, maxOrder);
	return p.radix ? { m: radixSigned(p.m), s: 0, order: 1 } : p;
}

/** Let-coercion to Currency, as a count of ten-thousandths; error 6 out of range. */
export function toCur(v: Value, env: VbaEnv = DEFAULT_ENV): bigint {
	switch (v.vt) {
		case 6:
			return v.v;
		case 14:
			return decToCur({ m: v.v, s: v.s });
		case 20: {
			const r = v.v * 10_000n;
			if (r > CUR_MAX || r < CUR_MIN) overflow();
			return r;
		}
		case 8: {
			const p = signedParsed(v.v, env, ORDER_CURRENCY);
			const shift = p.s - 4;
			const r =
				shift <= 0
					? p.m * pow10(-shift)
					: shift > digitCount(p.m) + 1
						? 0n
						: divRoundEven(p.m, pow10(shift));
			if (r > CUR_MAX || r < CUR_MIN) overflow();
			return r;
		}
		case 9:
			return toCur(scalar(v), env);
		default:
			return curFromNumber(toDbl(v, env));
	}
}

/** Let-coercion to Decimal, as a {@link Dec}; error 6 out of range. */
export function toDec(v: Value, env: VbaEnv = DEFAULT_ENV): Dec {
	switch (v.vt) {
		case 14:
			return { m: v.v, s: v.s };
		case 6:
			return curToDec(v.v);
		case 20:
			return decFit(v.v, 0);
		case 2:
		case 3:
		case 17:
			return { m: BigInt(v.v), s: 0 };
		case 4:
			return decFromNumber(v.v, 7);
		case 8: {
			const p = signedParsed(v.v, env, ORDER_DECIMAL);
			if (p.s < 0) return decFit(p.m * pow10(-p.s), 0);
			return decFit(p.m, p.s);
		}
		case 9:
			return toDec(scalar(v), env);
		default:
			return decFromNumber(toDbl(v, env));
	}
}
