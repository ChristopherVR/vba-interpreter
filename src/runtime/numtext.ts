// Numbers to and from text under the regional settings ([MS-VBAL] 5.5.1.2.4).
import { EN_US, type VbaLocale } from './locale';

/** An exact parsed number: `m * 10^-s` (`s` may be negative). */
export interface ParsedNum {
	readonly m: bigint;
	readonly s: number;
	/**
	 * True for `&H`/`&O` text: `m` is then the unsigned value, which each destination type wraps
	 * to its own width (`radixFor`).
	 */
	readonly radix?: boolean;
}

const WS = /^[ \t\r\n\u00a0]+|[ \t\r\n\u00a0]+$/g;

/** Parses `&Hffff` / `&O777` to its unsigned value (at most 64 bits). */
function parseRadix(text: string): ParsedNum | undefined {
	const match = /^&([HO])([0-9A-F]+)&?$/i.exec(text);
	if (!match) return undefined;
	const hex = match[1]?.toUpperCase() === 'H';
	const digits = match[2] ?? '';
	if (!hex && /[89A-F]/i.test(digits)) return undefined;
	const value = BigInt(hex ? `0x${digits}` : `0o${digits}`);
	if (value >= 1n << 64n) return undefined;
	return { m: value, s: 0, radix: true };
}

/**
 * The value of `&H`/`&O` text for an integer destination of `bits` width and range [min, max]:
 * it is kept when it fits, read as two's complement when it fits the width, else undefined
 * (overflow). Floating and fixed-point destinations read it as a 32-bit value when it has at
 * most 32 bits, else as 64 bits (`radixSigned`).
 */
export function radixFor(u: bigint, min: bigint, max: bigint): bigint | undefined {
	if (u <= max) return u;
	const bits = BigInt((max - min + 1n).toString(2).length - 1);
	if (min < 0n && u < 1n << bits) return u - (1n << bits);
	return undefined;
}

export const radixSigned = (u: bigint): bigint =>
	u < 1n << 32n ? BigInt.asIntN(32, u) : BigInt.asIntN(64, u);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = new WeakMap<VbaLocale, RegExp>();

function numberPattern(loc: VbaLocale): RegExp {
	let pattern = patterns.get(loc);
	if (!pattern) {
		const g = escape(loc.thousands);
		const d = escape(loc.decimal);
		// integer part (grouping allowed between digits), optional fraction, optional exponent.
		pattern = new RegExp(
			`^(\\d(?:\\d|${g}(?=\\d))*)?(?:${d}(\\d*))?(?:[ \\t]*[eEdD][ \\t]*([+-]?)[ \\t]*(\\d+))?$`,
		);
		patterns.set(loc, pattern);
	}
	return pattern;
}

/**
 * Parses a numeric-coercion string: `[WS] [sign [WS]] number [exponent] [WS]`, where the number
 * may carry the locale's grouping and currency symbols, parentheses for negatives, or a trailing
 * sign. Returns undefined when the text is not a number.
 */
export function parseNum(input: string, loc: VbaLocale = EN_US): ParsedNum | undefined {
	let text = input.replace(WS, '');
	if (text === '') return undefined;
	if (text.startsWith('&')) return parseRadix(text);
	let neg = false;
	let signed = false;
	if (text.startsWith('(') && text.endsWith(')')) {
		neg = true;
		signed = true;
		text = text.slice(1, -1).replace(WS, '');
	}
	const stripCurrency = (): void => {
		const sym = loc.currencySymbol;
		if (!sym) return;
		if (text.startsWith(sym)) text = text.slice(sym.length).replace(WS, '');
		else if (text.endsWith(sym)) text = text.slice(0, -sym.length).replace(WS, '');
	};
	stripCurrency();
	if (!signed && (text.startsWith('-') || text.startsWith('+'))) {
		neg = text.startsWith('-');
		signed = true;
		text = text.slice(1).replace(WS, '');
		stripCurrency();
	}
	if (!signed && (text.endsWith('-') || text.endsWith('+'))) {
		neg = text.endsWith('-');
		text = text.slice(0, -1).replace(WS, '');
		stripCurrency();
	}
	const match = numberPattern(loc).exec(text);
	if (!match) return undefined;
	const int = (match[1] ?? '').split(loc.thousands).join('');
	const frac = match[2] ?? '';
	if (int === '' && frac === '') return undefined;
	const expDigits = match[4];
	const exp = expDigits === undefined ? 0 : Number(`${match[3] ?? ''}${expDigits}`);
	if (!Number.isFinite(exp) || Math.abs(exp) > 100_000) return undefined;
	const m = BigInt(`${int}${frac}` || '0');
	return { m: neg ? -m : m, s: frac.length - exp };
}

/** The nearest double to a parsed number. */
export function parsedToNumber(p: ParsedNum): number {
	if (p.radix) return Number(radixSigned(p.m));
	if (p.m === 0n) return 0;
	return Number.parseFloat(`${p.m}e${-p.s}`);
}

/**
 * A double or single as VBA's `CStr` writes it: at most `maxDigits` (15 or 7) significant digits,
 * trailing zeros removed, scientific notation (`1.5E+20`, `1E-07`) when the digits do not fit.
 */
export function floatToStr(x: number, maxDigits = 15, decimal = '.'): string {
	// Office keeps the sign of a negative zero: CStr(-0#) is "-0".
	if (x === 0) return Object.is(x, -0) ? '-0' : '0';
	if (Number.isNaN(x)) return '-1.#IND';
	if (!Number.isFinite(x)) return x > 0 ? '1.#INF' : '-1.#INF';
	const [mant = '0', expText = '0'] = Math.abs(x)
		.toExponential(maxDigits - 1)
		.split('e');
	let digits = mant.replace('.', '').replace(/0+$/, '');
	if (digits === '') digits = '0';
	const e = Number(expText);
	const sign = x < 0 ? '-' : '';
	let body: string;
	if (e >= maxDigits || (e < 0 && -e - 1 + digits.length > maxDigits)) {
		const rest = digits.slice(1);
		const ee = Math.abs(e).toString().padStart(2, '0');
		body = `${digits[0]}${rest ? decimal + rest : ''}E${e < 0 ? '-' : '+'}${ee}`;
	} else if (e < 0) {
		body = `0${decimal}${'0'.repeat(-e - 1)}${digits}`;
	} else {
		const int = digits.slice(0, e + 1).padEnd(e + 1, '0');
		const frac = digits.slice(e + 1);
		body = frac ? `${int}${decimal}${frac}` : int;
	}
	return sign + body;
}

/** Replaces "." with the locale's decimal symbol in a plain digit string. */
export const localDecimal = (plain: string, loc: VbaLocale): string =>
	loc.decimal === '.' ? plain : plain.replace('.', loc.decimal);
