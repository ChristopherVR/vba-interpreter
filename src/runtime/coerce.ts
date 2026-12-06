// Let-coercion ([MS-VBAL] 5.5.1.2): converting any value to a declared type. These are the
// conversions behind assignment to typed variables, the C* functions and every operator.
import { dateToStr, parseDate } from './date-text';
import { checkDate } from './date-serial';
import { VbaRuntimeError } from './errors';
import {
	CUR_MAX,
	CUR_MIN,
	curFromNumber,
	curToDec,
	curToNumber,
	curToString,
	decFit,
	decFromNumber,
	decToCur,
	decToNumber,
	decToString,
	divRoundEven,
	pow10,
	roundEven,
	type Dec,
} from './fixed';
import { defaultValue } from './host';
import { EN_US, type VbaLocale } from './locale';
import {
	floatToStr,
	localDecimal,
	parseNum,
	parsedToNumber,
	radixFor,
	radixSigned,
	type ParsedNum,
} from './numtext';
import {
	EMPTY_STR,
	FALSE,
	TRUE,
	VT,
	vByte,
	vCur,
	vDate,
	vDbl,
	vDec,
	vErr,
	vInt,
	vLLng,
	vLng,
	vSng,
	vStr,
	type Value,
} from './value';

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
 * The simple data value of a value ([MS-VBAL] 5.6.2.2): an object's default member, Nothing raises
 * 91. Hosts whose default member is asynchronous must be resolved by the executor first
 * (`resolveDefault` in host.ts); this synchronous path then raises error 51.
 */
export function scalar(v: Value): Value {
	if (v.vt !== 9) return v;
	if (v.v === null) throw new VbaRuntimeError(91);
	const result = defaultValue(v.v);
	if (result instanceof Promise) {
		throw new VbaRuntimeError(
			51,
			'Internal error: an asynchronous default member was not resolved',
		);
	}
	return result.vt === 9 ? scalar(result) : result;
}

/** An exact parsed string number, or type mismatch. */
function parsed(s: string, loc: VbaLocale): ParsedNum {
	return parseNum(s, loc) ?? mismatch();
}

/** A parsed number with `&H`/`&O` text read as a signed 32- or 64-bit value. */
function signedParsed(s: string, loc: VbaLocale): ParsedNum {
	const p = parsed(s, loc);
	return p.radix ? { m: radixSigned(p.m), s: 0 } : p;
}

/** A parsed number rounded half to even to an integer. */
function parsedToInteger(p: ParsedNum): bigint {
	if (p.s <= 0) {
		if (-p.s > 40) overflow();
		return p.m * pow10(-p.s);
	}
	if (p.s > 60) return 0n;
	return divRoundEven(p.m, pow10(p.s));
}

/** Any value as an integer (half to even) within [min, max], else error 6. */
export function toBigInt(v: Value, min: bigint, max: bigint, loc: VbaLocale = EN_US): bigint {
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
			const p = parsed(v.v, loc);
			if (p.radix) return radixFor(p.m, min, max) ?? overflow();
			r = parsedToInteger(p);
			break;
		}
		case 9:
			return toBigInt(scalar(v), min, max, loc);
		default:
			return mismatch();
	}
	if (r < min || r > max) overflow();
	return r;
}

function toSmallInt(v: Value, min: number, max: number, loc: VbaLocale): number {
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
	return Number(toBigInt(v, BigInt(min), BigInt(max), loc));
}

export const toInt = (v: Value, loc: VbaLocale = EN_US): number =>
	toSmallInt(v, -32_768, 32_767, loc);
export const toLng = (v: Value, loc: VbaLocale = EN_US): number =>
	toSmallInt(v, -2_147_483_648, 2_147_483_647, loc);
export const toByte = (v: Value, loc: VbaLocale = EN_US): number => toSmallInt(v, 0, 255, loc);
export const toLLng = (v: Value, loc: VbaLocale = EN_US): bigint =>
	toBigInt(v, -9_223_372_036_854_775_808n, 9_223_372_036_854_775_807n, loc);

const DBL_MAX = Number.MAX_VALUE;
const SNG_MAX = 3.4028234663852886e38;

export function toDbl(v: Value, loc: VbaLocale = EN_US): number {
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
			const x = parsedToNumber(parsed(v.v, loc));
			if (!Number.isFinite(x)) overflow();
			return x;
		}
		case 9:
			return toDbl(scalar(v), loc);
		default:
			return mismatch();
	}
}

export function toSng(v: Value, loc: VbaLocale = EN_US): number {
	const x = toDbl(v, loc);
	if (Number.isFinite(x) && Math.abs(x) > SNG_MAX) overflow();
	return Math.fround(x);
}

export function toCur(v: Value, loc: VbaLocale = EN_US): bigint {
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
			const p = signedParsed(v.v, loc);
			const r =
				p.s <= 4
					? p.m * pow10(Math.min(4 - p.s, 60))
					: divRoundEven(p.m, pow10(Math.min(p.s - 4, 60)));
			if (r > CUR_MAX || r < CUR_MIN) overflow();
			return r;
		}
		case 9:
			return toCur(scalar(v), loc);
		default:
			return curFromNumber(toDbl(v, loc));
	}
}

export function toDec(v: Value, loc: VbaLocale = EN_US): Dec {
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
			const p = signedParsed(v.v, loc);
			if (p.s < -40) overflow();
			return decFit(p.s < 0 ? p.m * pow10(-p.s) : p.m, Math.max(p.s, 0));
		}
		case 9:
			return toDec(scalar(v), loc);
		default:
			return decFromNumber(toDbl(v, loc));
	}
}

export function toBool(v: Value, loc: VbaLocale = EN_US): boolean {
	switch (v.vt) {
		case 11:
			return v.v;
		case 0:
			return false;
		case 1:
			return nullUse();
		case 8: {
			const t = v.v.trim();
			const lower = t.toLowerCase();
			if (lower === 'true' || lower === loc.trueName.toLowerCase() || t === '#TRUE#') return true;
			if (lower === 'false' || lower === loc.falseName.toLowerCase() || t === '#FALSE#')
				return false;
			return toDbl(v, loc) !== 0;
		}
		case 6:
		case 20:
		case 14:
			return v.v !== 0n;
		case 9:
			return toBool(scalar(v), loc);
		default:
			return toDbl(v, loc) !== 0;
	}
}

/** @param year the year a date string without one takes. */
export function toDate(v: Value, loc: VbaLocale = EN_US, year?: number): number {
	switch (v.vt) {
		case 7:
			return v.v;
		case 0:
			return 0;
		case 8: {
			const d = parseDate(v.v, loc, year);
			if (d !== undefined) return d;
			const p = parseNum(v.v, loc);
			if (!p) return mismatch();
			const x = parsedToNumber(p);
			if (!Number.isFinite(x)) mismatch();
			return checkDate(x);
		}
		case 9:
			return toDate(scalar(v), loc, year);
		default:
			return checkDate(toDbl(v, loc));
	}
}

export function toStr(v: Value, loc: VbaLocale = EN_US): string {
	switch (v.vt) {
		case 8:
			return v.v;
		case 0:
			return '';
		case 1:
			return nullUse();
		case 11:
			return v.v ? 'True' : 'False';
		case 2:
		case 3:
		case 17:
			return String(v.v);
		case 20:
			return v.v.toString();
		case 4:
			return floatToStr(v.v, 7, loc.decimal);
		case 5:
			return floatToStr(v.v, 15, loc.decimal);
		case 6:
			return localDecimal(curToString(v.v), loc);
		case 14:
			return localDecimal(decToString({ m: v.v, s: v.s }), loc);
		case 7:
			return dateToStr(v.v, loc);
		case 10:
			return `Error ${v.v}`;
		case 9:
			return toStr(scalar(v), loc);
		default:
			return mismatch();
	}
}

/** `CVErr` / Let-coercion to Error: a Long between 0 and 65535, else error 5. */
export function toErr(v: Value, loc: VbaLocale = EN_US): Value {
	if (v.vt === 10) return v;
	const n = toLng(v, loc);
	if (n < 0 || n > 65_535) throw new VbaRuntimeError(5);
	return vErr(n);
}

/**
 * Let-coerces a value to a declared scalar type (`VT.*`). `VT.Variant` returns the value itself
 * (objects resolved to their default member). Arrays, UDTs and objects use their own paths.
 */
export function letAs(vt: number, v: Value, loc: VbaLocale = EN_US): Value {
	if (vt === VT.Variant) return v.vt === 9 ? scalar(v) : v;
	if (vt === VT.Object) {
		if (v.vt !== 9) throw new VbaRuntimeError(424);
		return v;
	}
	if (v.vt === vt) return v;
	if (v.vt === 10 && vt !== VT.Error && vt !== VT.String) return mismatch();
	switch (vt) {
		case VT.Integer:
			return vInt(toInt(v, loc));
		case VT.Long:
			return vLng(toLng(v, loc));
		case VT.Byte:
			return vByte(toByte(v, loc));
		case VT.LongLong:
			return vLLng(toLLng(v, loc));
		case VT.Single:
			return vSng(toSng(v, loc));
		case VT.Double:
			return vDbl(toDbl(v, loc));
		case VT.Currency:
			return vCur(toCur(v, loc));
		case VT.Decimal: {
			const d = toDec(v, loc);
			return vDec(d.m, d.s);
		}
		case VT.Date:
			return vDate(toDate(v, loc));
		case VT.String: {
			const s = toStr(v, loc);
			return s === '' ? EMPTY_STR : vStr(s);
		}
		case VT.Boolean:
			return toBool(v, loc) ? TRUE : FALSE;
		case VT.Error:
			return toErr(v, loc);
		default:
			return mismatch();
	}
}

/** A Double that is out of Double range raises 6 (for results of float arithmetic). */
export function checkDbl(x: number): number {
	if (!Number.isFinite(x) && !Number.isNaN(x)) overflow();
	if (Math.abs(x) > DBL_MAX) overflow();
	return x;
}

/** Pads or truncates a string to a fixed length (`String * n`, [MS-VBAL] 5.5.1.2.5). */
export const fixLen = (s: string, n: number): string =>
	s.length >= n ? s.slice(0, n) : s.padEnd(n, ' ');
