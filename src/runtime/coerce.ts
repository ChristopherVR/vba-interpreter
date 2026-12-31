// Let-coercion ([MS-VBAL] 5.5.1.2): converting any value to a declared type. `letAs` is
// assignment to a typed variable and the operand conversions of the operators; `convert` is the
// C* functions, which differ only in reading Error values (CInt(CVErr(5)) is 5 where assigning
// CVErr(5) to an Integer raises 13). The numeric conversions live in coerce-num.ts.
import { narrow, widenCurrency } from '../numeric/extended';
import { binaryString, fromByteArray } from './binary-string';
import { checkDate, isDateSerial } from './date-serial';
import { dateToStr, parseDate } from './date-text';
import { checkStringLength } from './limits';
import { chargeWork, currentYear, DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { curCheck, curToString, decToString } from './fixed';
import { parseNum, parsesAsDouble, parsedToNumber } from './numparse';
import { floatToStr, localDecimal } from './numtext';
import { scalar } from './scalar';
import { toByte, toCur, toDbl, toDec, toInt, toLLng, toLng, toSng } from './coerce-num';
import {
	EMPTY_STR,
	FALSE,
	TRUE,
	errorNumber,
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
	type VStr,
} from './value';

export { toBigInt, toByte, toCur, toDbl, toDec, toInt, toLLng, toLng, toSng } from './coerce-num';
export { scalar } from './scalar';

const mismatch = (): never => {
	throw new VbaRuntimeError(13);
};
const nullUse = (): never => {
	throw new VbaRuntimeError(94);
};

function boolName(s: string, env: VbaEnv): boolean | undefined {
	const lower = s.toLowerCase();
	if (lower === 'true' || lower === env.locale.trueName.toLowerCase()) return true;
	if (lower === 'false' || lower === env.locale.falseName.toLowerCase()) return false;
	return undefined;
}

/** The Boolean a String spells: exact #TRUE#/#FALSE#, or an unpadded name (any case). */
export function boolText(s: string, env: VbaEnv = DEFAULT_ENV): boolean | undefined {
	if (s === '#TRUE#') return true;
	if (s === '#FALSE#') return false;
	return boolName(s, env);
}

// Office ignores these collation characters in plain Boolean names, not in #TRUE#/#FALSE#.
const BOOL_NAME_IGNORABLE = /[\0\u00AD\uFEFF]/gu;

/**
 * Let-coercion to Boolean: a number is True when it is not 0; a String reads as "True", "False"
 * or the locale's names (see {@link boolText}) or else as a number; Empty is False. Null raises
 * error 94 and a value of the wrong kind error 13.
 */
export function toBool(v: Value, env: VbaEnv = DEFAULT_ENV): boolean {
	switch (v.vt) {
		case 11:
			return v.v;
		case 0:
			return false;
		case 1:
			return nullUse();
		case 8:
			return (
				boolText(v.v, env) ??
				boolName(v.v.replace(BOOL_NAME_IGNORABLE, ''), env) ??
				toDbl(v, env) !== 0
			);
		case 6:
		case 20:
		case 14:
			return v.v !== 0n;
		case 9:
			return toBool(scalar(v), env);
		default:
			return toDbl(v, env) !== 0;
	}
}

/**
 * A Date serial. A String reads as a date or time (a date without a year takes the current year
 * of the environment's clock), else as a number within the Date range. Outside it, a String or a
 * Variant number raises 13 and a `typed` number (a literal or a variable of a declared numeric
 * type) raises 6: CDate("3000000") and CDate(x) with `x = 3000000` in a Variant are 13,
 * CDate(3000000) is 6.
 */
export function toDate(v: Value, env: VbaEnv = DEFAULT_ENV, typed = false): number {
	switch (v.vt) {
		case 7:
			return v.v;
		case 0:
			return 0;
		case 8: {
			const d = parseDate(v.v, env.locale, currentYear(env));
			if (d !== undefined) return d;
			const p = parseNum(v.v, env.locale);
			if (!p || !parsesAsDouble(p)) return mismatch();
			const x = parsedToNumber(p);
			return isDateSerial(x) ? x : mismatch();
		}
		case 9:
			return toDate(scalar(v), env, typed);
		default: {
			const x = toDbl(v, env);
			if (isDateSerial(x)) return x;
			// Office raises 13 for a Variant number outside the Date range, 6 for a typed one.
			return typed ? checkDate(x) : mismatch();
		}
	}
}

/**
 * Let-coercion to String: numbers use the locale's decimal symbol (Single with 7 significant
 * digits, Double with 15), a Date as {@link dateToStr} writes it, a Boolean "True" or "False",
 * an Error value "Error n" and Empty "". Null raises error 94; an object reads through its
 * default member.
 */
export function toStr(v: Value, env: VbaEnv = DEFAULT_ENV): string {
	const loc = env.locale;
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
			return `Error ${errorNumber(v)}`;
		case 9:
			return toStr(scalar(v), env);
		default:
			return mismatch();
	}
}

/** `CVErr` / Let-coercion to Error: a Long between 0 and 65535, else error 5. */
export function toErr(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	if (v.vt === 10) return v;
	const n = toLng(v, env);
	if (n < 0 || n > 65_535) throw new VbaRuntimeError(5);
	return vErr(n);
}

/** Coerces a non-Error value to a scalar `VT.*` type. */
function coerceTo(vt: number, v: Value, env: VbaEnv, typed: boolean): Value {
	switch (vt) {
		case VT.Integer:
			return vInt(toInt(v, env));
		case VT.Long:
			return vLng(toLng(v, env));
		case VT.Byte:
			return vByte(toByte(v, env));
		case VT.LongLong:
			return vLLng(toLLng(v, env));
		case VT.Single:
			return vSng(toSng(v, env));
		case VT.Double:
			return vDbl(toDbl(v, env));
		case VT.Currency:
			return vCur(toCur(v, env));
		case VT.Decimal: {
			const d = toDec(v, env);
			return vDec(d.m, d.s);
		}
		case VT.Date:
			return vDate(toDate(v, env, typed));
		case VT.String: {
			if (v.vt === VT.Array) return fromByteArray(v, env);
			const s = toStr(v, env);
			return s === '' ? EMPTY_STR : vStr(s);
		}
		case VT.Boolean:
			return toBool(v, env) ? TRUE : FALSE;
		case VT.Error:
			return toErr(v, env);
		default:
			return mismatch();
	}
}

/**
 * Let-coerces a value to a declared scalar type (`VT.*`): assignment to a typed variable, field
 * or element, and operand conversion. `VT.Variant` returns the value itself (an object reads
 * through its default member). An Error value only goes to Variant or Error; any other type,
 * String included, raises 13. `typed` is true when the source has a declared type other than
 * Variant (a literal, a typed variable or expression); it only changes the error a number outside
 * the Date range raises (6 typed, 13 from a Variant).
 */
export function letAs(vt: number, v: Value, env: VbaEnv = DEFAULT_ENV, typed = false): Value {
	if (vt === VT.Variant) return v.vt === 9 ? scalar(v) : v;
	if (vt === VT.Object) {
		if (v.vt !== 9) throw new VbaRuntimeError(424);
		return v;
	}
	if (v.vt === vt) return v;
	if (vt === VT.Double && v.vt === 6) return vDbl(narrow(widenCurrency(curCheck(v.v))));
	if (v.vt === 9) return letAs(vt, scalar(v), env, typed);
	if (v.vt === 10 && vt !== VT.Error) return mismatch();
	return coerceTo(vt, v, env, typed);
}

/** Types the C* functions read an Error value's code into. */
const ERROR_AS_NUMBER: ReadonlySet<number> = new Set([
	VT.Integer,
	VT.Long,
	VT.Byte,
	VT.LongLong,
	VT.Single,
	VT.Double,
	VT.Currency,
	VT.Boolean,
]);

/**
 * The C* conversion functions (CInt, CStr, ...): `letAs`, except that an Error value converts to
 * its code for the numeric types and Boolean and to "Error n" for String, while CDec and CDate of
 * an Error raise 13 (observed in Office).
 */
export function convert(vt: number, v: Value, env: VbaEnv = DEFAULT_ENV, typed = false): Value {
	const x = scalar(v);
	if (x.vt === 10 && vt !== VT.Error && vt !== VT.Variant) {
		if (vt === VT.String) return vStr(toStr(x, env));
		if (!ERROR_AS_NUMBER.has(vt)) return mismatch();
		return coerceTo(vt, vLng(errorNumber(x)), env, typed);
	}
	// A qualified VBA.CDbl uses the library conversion, including its binary64
	// scaling step. The bare intrinsic uses doubleOperand instead.
	if (vt === VT.Double && x.vt === 6) return vDbl(toDbl(x, env));
	return letAs(vt, x, env, typed);
}

/** A Double that is out of Double range raises 6 (for results of float arithmetic). */
export function checkDbl(x: number): number {
	if (!Number.isFinite(x) && !Number.isNaN(x)) throw new VbaRuntimeError(6);
	return x;
}

/** The initial value of a `String * n`: n NUL characters (Office: Asc(s) is 0, Len(s) is n). */
export const fixedInit = (n: number): string => String.fromCharCode(0).repeat(n);

/** Pads or truncates a string to a fixed length (`String * n`, [MS-VBAL] 5.5.1.2.5). */
export const fixLen = (s: string, n: number): string =>
	s.length >= n ? s.slice(0, n) : s.padEnd(n, ' ');

/**
 * String `LSet` and `RSet` replace only complete UTF-16 units. An unmatched
 * byte in the destination stays in place, even when it is the entire string.
 */
export function alignString(
	target: Value,
	source: Value,
	side: 'left' | 'right',
	env: VbaEnv = DEFAULT_ENV,
): VStr {
	const dest = scalar(target);
	const width = toStr(dest, env).length;
	const tail = dest.vt === VT.String ? dest.tailByte : undefined;
	const length = width + (tail === undefined ? 0 : 1);
	checkStringLength(length, env.limits);
	chargeWork(env, length);
	const text = toStr(scalar(source), env);
	const result =
		side === 'left' || text.length >= width ? fixLen(text, width) : text.padStart(width, ' ');
	return binaryString(result, tail);
}
