// VBA.Conversion ([MS-VBAL] 6.1.2.3): the C* functions, CVErr, Error/Error$, Hex, Oct, Str and Val.
// (Fix and Int live with the maths functions.)
import { convert, letAs, scalar, toBigInt, toErr, toLng, toStr } from './coerce';
import { errorMessage, VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { basicIntegerPrefix, DOUBLE_ORDER, floatingZero, parsedToNumber } from './numparse';
import { floatToStr } from './numtext';
import { chargeWork, DEFAULT_ENV, type VbaEnv } from './env';
import { EMPTY_STR, NULL, VT, vDbl, vStr, type Value } from './value';

/**
 * A C* function: `convert`, which reads an Error value as its code where Office does. `typed` is
 * true when the argument is a literal or has a declared type other than Variant (CDate(3000000)
 * raises 6 where CDate of a Variant holding 3000000 raises 13).
 */
const conv =
	(vt: number) =>
	(v: Value, env: VbaEnv = DEFAULT_ENV, typed = false): Value =>
		convert(vt, v, env, typed);

/**
 * VBA's `CBool` function. The C* functions convert as assignment to a variable of the type does
 * (an object reads through its default member): Null raises error 94, a value of the wrong kind
 * 13 and a value out of range 6.
 */
export const cBool = conv(VT.Boolean);
/** VBA's `CByte` function: rounds half to even; error 6 outside 0 to 255. */
export const cByte = conv(VT.Byte);
/** VBA's `CCur` function: rounds to four decimal places; error 6 out of range. */
export const cCur = conv(VT.Currency);
/** VBA's `CDate` function: a number or a date or time string as a Date. */
export const cDate = conv(VT.Date);
/** VBA's `CDbl` function. */
export const cDbl = conv(VT.Double);
/** VBA's `CDec` function. */
export const cDec = conv(VT.Decimal);
/** VBA's `CInt` function: rounds half to even; error 6 outside -32768 to 32767. */
export const cInt = conv(VT.Integer);

/** Unqualified CInt in plain Basic reads a numeric prefix, with zero
 * for an unrecognised string. Other inputs keep the usual conversion. */
export function basicCInt(input: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const value = scalar(input);
	if (value.vt !== VT.String) return cInt(value, env);
	chargeWork(env, value.v.length);
	const prefix = basicIntegerPrefix(value.v, env.locale);
	return cInt(vDbl(prefix ? parsedToNumber(prefix) : 0), env);
}

/** VBA's `CLng` function: rounds half to even; error 6 outside the 32-bit signed range. */
export const cLng = conv(VT.Long);
/** VBA's `CLngLng` function: rounds half to even; error 6 outside the 64-bit signed range. */
export const cLngLng = conv(VT.LongLong);
/** LongPtr is LongLong on 64-bit Office, the platform this runtime models. */
export const cLngPtr = conv(VT.LongLong);
/** VBA's `CSng` function. */
export const cSng = conv(VT.Single);
/** VBA's `CStr` function (see {@link toStr} for the text of each type). */
export const cStr = conv(VT.String);
/**
 * The runtime names of the C* functions that take the trailing `typed` flag. Executors read this
 * rather than keeping their own list. cVar is not one: it never range-checks.
 */
export const TYPED_CONVERSIONS: ReadonlySet<string> = new Set([
	'cBool',
	'cByte',
	'cCur',
	'cDate',
	'cDbl',
	'cDec',
	'cInt',
	'cLng',
	'cLngLng',
	'cLngPtr',
	'cSng',
	'cStr',
]);

/** `CVar(v)`: the value itself. An object stays one: `Set v = CVar(o)` (Excel). */
export const cVar = (v: Value): Value => v;
/** `CVErr(n)`: an Error value, 0..65535. */
export const cVErr = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => toErr(scalar(v), env);

/** `Error(n)` / `Error$(n)`: the message of an error number. Without `n` executors pass Err.Number. */
export function error(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const k = toLng(scalar(n), env);
	if (k > 65_535) throw new VbaRuntimeError(6);
	const m = errorMessage(k);
	return m === '' ? EMPTY_STR : vStr(m);
}

/** The integer Hex and Oct print: two's complement in the width of the value's type. */
function radixDigits(v: Value, radix: 8 | 16, env: VbaEnv): string {
	let value: bigint;
	let bits: bigint;
	switch (v.vt) {
		case 0:
			return '0';
		case 17:
			value = BigInt(v.v);
			bits = 8n;
			break;
		case 2:
		case 11:
			value = BigInt(toLng(v, env));
			bits = 16n;
			break;
		case 3:
			value = BigInt(v.v);
			bits = 32n;
			break;
		default:
			// Everything else (LongLong, floating and fixed point, strings) prints 64 bits on 64-bit VBA.
			value = toBigInt(v, -(1n << 63n), (1n << 63n) - 1n, env);
			bits = 64n;
	}
	if (value < 0n) value += 1n << bits;
	return value.toString(radix).toUpperCase();
}

/** `Hex(n)`: Null gives Null; `Hex$` raises 94. */
export function hex(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(n);
	return v.vt === 1 ? NULL : vStr(radixDigits(v, 16, env));
}

/** VBA's `Hex$` function: as {@link hex}, but Null raises error 94. */
export function hexS(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(n);
	if (v.vt === 1) throw new VbaRuntimeError(94);
	return vStr(radixDigits(v, 16, env));
}

/**
 * VBA's `Oct` function: the octal digits of a number, two's complement in the width of its type
 * (8 bits for Byte, 16 for Integer and Boolean, 32 for Long, 64 for the rest). Null gives Null.
 */
export function oct(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(n);
	return v.vt === 1 ? NULL : vStr(radixDigits(v, 8, env));
}

/** VBA's `Oct$` function: as {@link oct}, but Null raises error 94. */
export function octS(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(n);
	if (v.vt === 1) throw new VbaRuntimeError(94);
	return vStr(radixDigits(v, 8, env));
}

/**
 * `Str(n)`: the number with "." as decimal symbol whatever the locale, and a leading space for
 * a positive number (the sign's place). Null gives Null.
 */
export function str(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(n);
	return v.vt === 1 ? NULL : strS(v, env);
}

/** VBA's `Str$` function: as {@link str}, but Null raises error 94. */
export function strS(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	let v = scalar(n);
	if (v.vt === 1) throw new VbaRuntimeError(94);
	if (v.vt === 8) v = letAs(VT.Double, v, env);
	let text: string;
	if (v.vt === 5) text = floatToStr(v.v, 15, '.');
	else if (v.vt === 4) text = floatToStr(v.v, 7, '.');
	else if (v.vt === 11 || v.vt === 7 || v.vt === 10) return vStr(toStr(v, env));
	else text = toStr(v, { ...env, locale: { ...env.locale, decimal: '.' } });
	// Str drops the zero before the decimal symbol: " .5", "-.5".
	text = text.replace(/^(-?)0\./, '$1.');
	const isNumber = v.vt !== 0;
	if (isNumber && !text.startsWith('-')) text = ` ${text}`;
	if (v.vt === 0) text = ' 0';
	return vStr(text);
}

const VAL_SKIP = /[ \t\n\r]/g;

/**
 * The signed value of `&H`/`&O` digits in Val, by the type character after them (observed in
 * Office, office-capture/expected/numbers.json): none keeps 16 bits when the value fits there,
 * else wraps to 32 ("&H1FFFFFFFF" is -1); "&" wraps to 32 bits without the 16-bit sign
 * ("&HFFFF&" is 65535); "%" is 16 bits or error 6; "^" is 64 bits; "!", "#" and "@" are 32 bits
 * when the value fits there, else 64.
 */
function radixValue(u: bigint, suffix: string | undefined): bigint {
	const signed = (x: bigint, bits: bigint): bigint => {
		const w = x & ((1n << bits) - 1n);
		return w >= 1n << (bits - 1n) ? w - (1n << bits) : w;
	};
	switch (suffix) {
		case '%':
			if (u >= 1n << 16n) throw new VbaRuntimeError(6);
			return signed(u, 16n);
		case '&':
			return signed(u, 32n);
		case '^':
			return signed(u, 64n);
		case undefined:
			return u < 1n << 16n ? signed(u, 16n) : signed(u, 32n);
		default:
			return u < 1n << 32n ? signed(u, 32n) : signed(u, 64n);
	}
}

type ValDecimalSuffix = '%' | '&' | '^' | '@';

const VAL_DECIMAL_WIDTH = {
	'%': { bits: 16, places: 0 },
	'&': { bits: 32, places: 0 },
	'^': { bits: 64, places: 0 },
	'@': { bits: 64, places: 4 },
} as const;

/** Validate decimal precision and range before binary conversion can round away the evidence. */
function valDecimalInteger(mantissa: string, exponent: number, suffix: ValDecimalSuffix): bigint {
	const { bits, places } = VAL_DECIMAL_WIDTH[suffix];
	const negative = mantissa.startsWith('-');
	const unsigned = mantissa.replace(/^[+-]/, '');
	const point = unsigned.indexOf('.');
	const decimals = point < 0 ? 0 : unsigned.length - point - 1;
	const digits = unsigned.replace('.', '').replace(/^0+/, '');
	const shift = exponent + places - decimals;
	const end = digits.length + Math.min(shift, 0);
	if (end < 0 || /[1-9]/.test(digits.slice(end))) throw new VbaRuntimeError(13);
	if (digits === '') return 0n;

	const padding = Math.max(shift, 0);
	// Even the unsigned 64-bit magnitude has at most 20 decimal digits; do not build a larger BigInt.
	if (end + padding > 20) throw new VbaRuntimeError(6);
	const absolute = BigInt(digits.slice(0, end) + '0'.repeat(padding));
	const limit = 1n << BigInt(bits - 1);
	// Desktop VBA accepts a negative unsigned 64-bit magnitude for a '^' suffix, then wraps it.
	if (negative && suffix === '^') {
		if (absolute >= limit * 2n) throw new VbaRuntimeError(6);
		return BigInt.asIntN(bits, -absolute);
	}
	if (negative ? absolute > limit : absolute >= limit) throw new VbaRuntimeError(6);
	return negative ? -absolute : absolute;
}

/**
 * `Val(s)`: the number at the start of a string, ignoring blanks, tabs and line feeds anywhere;
 * "." is always the decimal symbol; `&H`/`&O` prefixes are read, with an optional type
 * character. Always a Double.
 */
export function val(s: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(s);
	if (v.vt === VT.Null) throw new VbaRuntimeError(94);
	if (v.vt === VT.Error) throw new VbaRuntimeError(13);
	const raw = toStr(v, env);
	checkStringLength(raw.length, env.limits);
	const text = raw.replace(VAL_SKIP, '');
	const radix = /^&([HO])([0-9A-F]*)/i.exec(text);
	if (radix) {
		const hexa = radix[1]?.toUpperCase() === 'H';
		const digits = (radix[2] ?? '').match(hexa ? /^[0-9A-F]*/i : /^[0-7]*/)?.[0] ?? '';
		const after = text[2 + digits.length];
		const suffix = after !== undefined && '%&!#@^'.includes(after) ? after : undefined;
		const significant = digits.replace(/^0+/, '');
		if (significant === '') return vDbl(0);
		// Wider than 64 bits overflows (Val("&H1FFFFFFFFFFFFFFFF") raises 6).
		if (significant.length > (hexa ? 16 : 22)) throw new VbaRuntimeError(6);
		const value = BigInt(hexa ? `0x${significant}` : `0o${significant}`);
		if (value >= 1n << 64n) throw new VbaRuntimeError(6);
		return vDbl(Number(radixValue(value, suffix)));
	}
	const m = /^[+-]?(\d*)(\.\d*)?/.exec(text);
	const mantissa = m?.[0] ?? '';
	if (!/\d/.test(mantissa)) return vDbl(0);
	const exp = /^[EeDd]([+-]?\d+)/.exec(text.slice(mantissa.length));
	const exponent = Number(exp?.[1] ?? 0);
	const suffix = text[mantissa.length + (exp?.[0].length ?? 0)];
	const fixedWidth = suffix === '%' || suffix === '&' || suffix === '^' || suffix === '@';
	// Excel abandons a fixed-width number when its written exponent cannot fit a signed Long.
	if (fixedWidth && (exponent < -2_147_483_648 || exponent > 2_147_483_647)) return vDbl(0);
	const x = Number.parseFloat(`${mantissa.replace(/\.$/, '')}${exp ? `e${exp[1]}` : ''}`);
	if (!Number.isFinite(x)) throw new VbaRuntimeError(6);
	if (fixedWidth) {
		const integer = valDecimalInteger(mantissa, exponent, suffix);
		return vDbl(suffix === '@' ? (integer === 0n ? 0 : x) : Number(integer));
	}
	if (x === 0 && !/[1-9]/.test(mantissa)) {
		const dot = mantissa.indexOf('.');
		const scale = exponent - (dot < 0 ? 0 : mantissa.length - dot - 1);
		if (scale >= DOUBLE_ORDER) throw new VbaRuntimeError(6);
		return vDbl(floatingZero(scale, mantissa.startsWith('-')));
	}
	return vDbl(x);
}
