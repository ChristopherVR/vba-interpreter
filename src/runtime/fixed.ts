// Exact fixed-point arithmetic for Currency (a 64-bit count of ten-thousandths) and Decimal
// (a 96-bit integer scaled by 10^0..10^28), per [MS-VBAL] 2.1 and 5.5.1.2.1. Never floats.
import { VbaRuntimeError } from './errors';

export const CUR_SCALE = 10_000n;
/** The largest Currency, as a count of ten-thousandths (922,337,203,685,477.5807). */
export const CUR_MAX = 9_223_372_036_854_775_807n;
/** The smallest Currency, as a count of ten-thousandths (-922,337,203,685,477.5808). */
export const CUR_MIN = -9_223_372_036_854_775_808n;
export const DEC_MAX = (1n << 96n) - 1n;
export const DEC_MAX_SCALE = 28;

const overflow = (): never => {
	throw new VbaRuntimeError(6);
};

const POW10: bigint[] = [];
for (let i = 0, p = 1n; i <= 60; i++, p *= 10n) POW10.push(p);
/** The largest power of ten computed; callers keep their exponents far below it. */
const MAX_POW10 = 1000;
/** 10^n as a bigint, for 0 <= n <= 1000 (error 6 beyond: no VBA value needs more). */
export function pow10(n: number): bigint {
	const p = POW10[n];
	if (p !== undefined) return p;
	if (!Number.isInteger(n) || n < 0 || n > MAX_POW10) throw new VbaRuntimeError(6);
	return 10n ** BigInt(n);
}

/** The number of decimal digits of |m| (1 for 0). */
export const digitCount = (m: bigint): number => (m < 0n ? -m : m).toString().length;

const abs = (x: bigint): bigint => (x < 0n ? -x : x);

/** `n / d` rounded half to even (d > 0 or < 0, never 0). */
export function divRoundEven(n: bigint, d: bigint): bigint {
	if (d < 0n) {
		n = -n;
		d = -d;
	}
	let q = n / d;
	const r = n - q * d;
	const twice = abs(r) * 2n;
	if (twice > d || (twice === d && q % 2n !== 0n)) q += n < 0n ? -1n : 1n;
	return q;
}

/** A finite double rounded half to even to an integer. */
export function roundEven(x: number): number {
	const f = Math.floor(x);
	const diff = x - f;
	if (diff > 0.5) return f + 1;
	if (diff < 0.5) return f;
	return f % 2 === 0 ? f : f + 1;
}

// ---- Currency ----

export function curCheck(v: bigint): bigint {
	if (v > CUR_MAX || v < CUR_MIN) overflow();
	return v;
}

/**
 * A finite double times 10^places, rounded half to even from the double's exact binary value
 * (1.23465 is 1.23465000000000002522..., so it rounds up at four places, as Office does).
 */
export function scaleExact(x: number, places: number): bigint {
	const view = new DataView(new ArrayBuffer(8));
	view.setFloat64(0, x);
	const hi = view.getUint32(0);
	const biased = (hi >>> 20) & 0x7ff;
	let m = (BigInt(hi & 0xfffff) << 32n) | BigInt(view.getUint32(4));
	if (biased !== 0) m |= 1n << 52n;
	const exp = (biased === 0 ? 1 : biased) - 1075;
	const n = m * pow10(places);
	const r = exp >= 0 ? n << BigInt(exp) : divRoundEven(n, 1n << BigInt(-exp));
	return hi >>> 31 ? -r : r;
}

/** Currency from a double, rounded half to even to four decimals from its exact value. */
export function curFromNumber(x: number): bigint {
	if (!Number.isFinite(x) || Math.abs(x) > 1e15) overflow();
	return curCheck(scaleExact(x, 4));
}

/** A Currency (a count of ten-thousandths) as a Double. */
export const curToNumber = (v: bigint): number => Number(v) / 10_000;
export const curMul = (a: bigint, b: bigint): bigint => curCheck(divRoundEven(a * b, CUR_SCALE));

// ---- Decimal ----

/** A Decimal value: `m / 10^s`. */
export interface Dec {
	/** The signed integer mantissa, its absolute value less than 2^96. */
	readonly m: bigint;
	/** The scale: the number of decimal places, 0 to 28. */
	readonly s: number;
}

/** `m / 10^drop` rounded half to even (0 when every digit is dropped). */
function dropDigits(m: bigint, drop: number): bigint {
	if (drop <= 0) return m;
	if (drop > digitCount(m) + 1) return 0n;
	return divRoundEven(m, pow10(drop));
}

/**
 * Fits a mantissa and scale into Decimal's range: drops the fewest decimals needed, rounding once
 * from the exact value (never twice), else overflows.
 */
export function decFit(m: bigint, s: number): Dec {
	if (s > DEC_MAX_SCALE || (abs(m) > DEC_MAX && s > 0)) {
		let drop = Math.max(0, s - DEC_MAX_SCALE);
		if (abs(m) > DEC_MAX) drop = Math.max(drop, Math.min(s, digitCount(m) - digitCount(DEC_MAX)));
		let r = dropDigits(m, drop);
		while (abs(r) > DEC_MAX && drop < s) r = dropDigits(m, ++drop);
		m = r;
		s -= drop;
	}
	if (abs(m) > DEC_MAX) overflow();
	if (s < 0) {
		if (m === 0n) return { m, s: 0 };
		if (-s > digitCount(DEC_MAX)) overflow();
		m *= pow10(-s);
		s = 0;
		if (abs(m) > DEC_MAX) overflow();
	}
	return { m, s };
}

/** Drops trailing zero digits of the scale. */
export function decTrim(d: Dec): Dec {
	let { m, s } = d;
	while (s > 0 && m % 10n === 0n) {
		m /= 10n;
		s--;
	}
	return { m, s };
}

function align(a: Dec, b: Dec): [bigint, bigint, number] {
	const s = Math.max(a.s, b.s);
	return [a.m * pow10(s - a.s), b.m * pow10(s - b.s), s];
}

export function decAdd(a: Dec, b: Dec): Dec {
	const [x, y, s] = align(a, b);
	return decFit(x + y, s);
}

export function decSub(a: Dec, b: Dec): Dec {
	const [x, y, s] = align(a, b);
	return decFit(x - y, s);
}

export const decMul = (a: Dec, b: Dec): Dec => decFit(a.m * b.m, a.s + b.s);

/**
 * The quotient, rounded once, half to even, at the largest scale (at most 28) whose mantissa fits
 * 96 bits: Office's 29 significant digits (CDec(806426) / 533 = 1512.9943714821763602251407129).
 */
export function decDiv(a: Dec, b: Dec): Dec {
	if (b.m === 0n) throw new VbaRuntimeError(11);
	const quotientAt = (scale: number): bigint => {
		const shift = scale - a.s + b.s;
		const n = shift >= 0 ? a.m * pow10(shift) : a.m;
		const d = shift >= 0 ? b.m : b.m * pow10(-shift);
		return divRoundEven(n, d);
	};
	let scale = DEC_MAX_SCALE;
	let q = quotientAt(scale);
	while (abs(q) > DEC_MAX && scale > 0) {
		// Drop as many digits as the excess needs, then one more if rounding carried over.
		scale = Math.max(0, scale - Math.max(1, digitCount(q) - digitCount(DEC_MAX)));
		q = quotientAt(scale);
	}
	if (abs(q) > DEC_MAX) overflow();
	return decTrim({ m: q, s: scale });
}

export function decCmp(a: Dec, b: Dec): number {
	const [x, y] = align(a, b);
	return x < y ? -1 : x > y ? 1 : 0;
}

export const decNeg = (a: Dec): Dec => ({ m: -a.m, s: a.s });

/** Decimal from a double: rounded to 15 significant digits first, as Office converts. */
export function decFromNumber(x: number, digits = 15): Dec {
	if (!Number.isFinite(x)) overflow();
	if (x === 0) return { m: 0n, s: 0 };
	return decFromString(x.toPrecision(digits));
}

/** Decimal from a plain decimal string ("-12.5", "1.5e-3"); the caller validated the syntax. */
export function decFromString(text: string): Dec {
	const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text.trim());
	if (!match) throw new VbaRuntimeError(13);
	const [, sign = '', int = '', frac = '', exp = '0'] = match;
	let m = BigInt(`${int}${frac}` || '0');
	let s = frac.length - Number(exp);
	if (sign === '-') m = -m;
	if (s < 0) {
		if (-s > 40) overflow();
		m *= pow10(-s);
		s = 0;
	}
	return decTrim(decFit(m, s));
}

/** A Decimal as the nearest Double. */
export function decToNumber(d: Dec): number {
	return Number.parseFloat(decToString(d));
}

/** Plain digits with "." as the decimal symbol, trailing zeros removed. */
export function decToString(d: Dec): string {
	const { m, s } = decTrim(d);
	const neg = m < 0n;
	let digits = abs(m).toString();
	if (s > 0) {
		digits = digits.padStart(s + 1, '0');
		digits = `${digits.slice(0, -s)}.${digits.slice(-s)}`;
	}
	return neg ? `-${digits}` : digits;
}

/** Rounds half to even to `places` decimals. */
export function decRound(d: Dec, places: number): Dec {
	if (d.s <= places) return d;
	return decFit(divRoundEven(d.m, pow10(d.s - places)), places);
}

/** Truncates toward zero to an integer value (scale 0). */
export const decTrunc = (d: Dec): Dec => ({ m: d.m / pow10(d.s), s: 0 });

export const curToDec = (v: bigint): Dec => decTrim({ m: v, s: 4 });

/** Currency from a Decimal, rounded half to even to four decimals. */
export function decToCur(d: Dec): bigint {
	const r = d.s <= 4 ? d.m * pow10(4 - d.s) : divRoundEven(d.m, pow10(d.s - 4));
	return curCheck(r);
}

/** Plain digits of a Currency with "." and no trailing zeros. */
export const curToString = (v: bigint): string => decToString({ m: v, s: 4 });
