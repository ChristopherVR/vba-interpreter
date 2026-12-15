// Excel 16 keeps 64 significant binary digits between arithmetic operations in
// a typed Double expression. The literals themselves have Double precision.
// Keep m * 2^e normalised to 64 bits after each operation, rounding ties to even.
export interface Extended {
	readonly m: bigint;
	readonly e: number;
}

const ZERO: Extended = Object.freeze({ m: 0n, e: 0 });
// Extended exponents run from -16382 to 16383, with a 64-bit mantissa.
const MIN_EXPONENT = -16382 - 63;
export const MAX_EXPONENT = 16383 - 63;
const abs = (n: bigint): bigint => (n < 0n ? -n : n);

function roundRatio(n: bigint, d: bigint): bigint {
	const q = n / d;
	const twice = (n % d) * 2n;
	return twice > d || (twice === d && q % 2n !== 0n) ? q + 1n : q;
}

// Round (numerator / denominator) * 2^e. Both inputs have at most 130 bits:
// a product or a sum shifted only far enough to affect rounding.
function normalise(numerator: bigint, denominator: bigint, e: number): Extended {
	if (numerator === 0n) return ZERO;
	const sign = numerator * denominator < 0n ? -1n : 1n;
	const n = abs(numerator);
	const d = abs(denominator);
	let shift = 63 + d.toString(2).length - n.toString(2).length;
	let a = n << BigInt(Math.max(0, shift));
	const b = d << BigInt(Math.max(0, -shift));
	if (a < b << 63n) {
		a <<= 1n;
		shift++;
	}
	// At the subnormal boundary round the original ratio directly to the
	// smallest quantum. Rounding to a full mantissa first can change a tie.
	const loss = MIN_EXPONENT - (e - shift);
	if (loss > 64) return ZERO;
	if (loss > 0) {
		const units = roundRatio(a, b << BigInt(loss));
		if (!units) return ZERO;
		const pad = 64 - units.toString(2).length;
		return { m: sign * (units << BigInt(pad)), e: MIN_EXPONENT - pad };
	}
	const m = roundRatio(a, b);
	if (m === 1n << 64n) return { m: sign * (m >> 1n), e: e - shift + 1 };
	return { m: sign * m, e: e - shift };
}

/** Truncate toward zero (Fix), or toward negative infinity (Int).
 * Keep integer results above 2^53 exact until an actual Double store. */
export function integral(x: Extended, floor: boolean): Extended {
	if (x.e >= 0 || x.m === 0n) return x;
	if (x.e <= -64) return floor && x.m < 0n ? widen(-1) : ZERO;
	const shift = BigInt(-x.e);
	const units = floor ? x.m >> shift : x.m / (1n << shift);
	return normalise(units, 1n, 0);
}

/** Widen a signed 64-bit count of ten-thousandths without a Double store. */
export function widenCurrency(units: bigint): Extended {
	return normalise(units, 10000n, 0);
}

/** Widen a finite binary64 literal exactly, including subnormals. */
export function widen(value: number): Extended {
	if (value === 0) return ZERO;
	const bits = new DataView(new ArrayBuffer(8));
	bits.setFloat64(0, Math.abs(value));
	const raw = bits.getBigUint64(0);
	const exponent = Number(raw >> 52n);
	const fraction = raw & ((1n << 52n) - 1n);
	const m = exponent === 0 ? fraction : fraction + (1n << 52n);
	return normalise(value < 0 ? -m : m, 1n, Math.max(1, exponent) - 1075);
}

/** Round only the final value to a Double, using a fixed quantum below the normal range. */
export function narrow({ m, e }: Extended): number {
	if (e >= -1074) return Number(m) * 2 ** e;
	if (e < -1138) return m < 0n ? -0 : 0;
	const units = roundRatio(abs(m), 1n << BigInt(-1074 - e));
	return (m < 0n ? -1 : 1) * Number(units) * Number.MIN_VALUE;
}

function sum(x: Extended, y: Extended): Extended {
	if (x.m === 0n) return y;
	if (y.m === 0n) return x;
	const [hi, lo] = x.e >= y.e ? [x, y] : [y, x];
	const shift = hi.e - lo.e;
	if (shift > 65) return hi;
	return normalise((hi.m << BigInt(shift)) + lo.m, 1n, lo.e);
}

/** Leave divide-by-zero to the normal operator so On Error can handle it. */
export function calculate(op: string, x: Extended, y: Extended): Extended | undefined {
	switch (op) {
		case '+':
			return sum(x, y);
		case '-':
			return sum(x, { m: -y.m, e: y.e });
		case '*':
			return normalise(x.m * y.m, 1n, x.e + y.e);
		case '/':
			return y.m === 0n ? undefined : normalise(x.m, y.m, x.e - y.e);
		default:
			return undefined;
	}
}
