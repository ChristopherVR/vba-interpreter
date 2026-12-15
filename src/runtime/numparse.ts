// Parsing numeric text under the regional settings ([MS-VBAL] 5.5.1.2.4): what CDbl, CLng, CCur,
// CDec, IsNumeric and every String-to-number coercion read. One linear scan; the digits beyond the
// first 40 significant ones are folded into the exponent with a sticky digit, so a million-digit
// string costs a million character steps and rounds exactly like the full number would.
import type { VbaLocale } from './locale';

/** Significant digits kept from the text (enough for Decimal's 29 and correct rounding). */
const KEEP_DIGITS = 40;
/** An exponent written with more digits than this is clamped (the value is then 0 or overflows). */
const MAX_EXPONENT = 999_999_999;

/** A parsed number: `m * 10^-s` (`s` may be negative). */
export interface ParsedNum {
	/** The integer mantissa. */
	readonly m: bigint;
	/** The scale: the value is `m * 10^-s`. */
	readonly s: number;
	/**
	 * The text's order of magnitude as Office checks it: the integer digits it spells (leading
	 * zeros dropped, at least one) plus its exponent. "0E10" has order 11, too big for a Long even
	 * though it is zero.
	 */
	readonly order: number;
	/** A minus sign on an all-zero decimal mantissa, which BigInt cannot retain. */
	readonly negativeZero?: true;
	/** `&H`/`&O` text: `m` is the unsigned value, which each destination wraps to its width. */
	readonly radix?: boolean;
	/** `&H`/`&O` text wider than 64 bits. */
	readonly radixOverflow?: boolean;
}

/** Parses `&Hffff` / `&O777` (any number of leading zeros, an optional trailing `&`). */
function parseRadix(text: string): ParsedNum | undefined {
	const match = /^&([HO])([0-9A-F]+)$/i.exec(text);
	if (!match) return undefined;
	const hex = match[1]?.toUpperCase() === 'H';
	const digits = (match[2] ?? '').replace(/^0+/, '');
	if (!hex && /[89A-F]/i.test(digits)) return undefined;
	const tooWide = hex
		? digits.length > 16
		: digits.length > 22 || (digits.length === 22 && digits[0] !== '1');
	if (tooWide) return { m: 0n, s: 0, order: 1, radix: true, radixOverflow: true };
	const m = digits === '' ? 0n : BigInt(hex ? `0x${digits}` : `0o${digits}`);
	return { m, s: 0, order: 1, radix: true };
}

/**
 * The value of `&H`/`&O` text for an integer destination of range [min, max]: kept when it fits,
 * read as two's complement when it fits the width, else undefined (overflow).
 */
export function radixFor(u: bigint, min: bigint, max: bigint): bigint | undefined {
	if (u <= max) return u;
	const bits = BigInt((max - min + 1n).toString(2).length - 1);
	if (min < 0n && u < 1n << bits) return u - (1n << bits);
	return undefined;
}

/** `&H`/`&O` text for a floating or fixed-point destination: 32-bit when it fits, else 64-bit. */
export const radixSigned = (u: bigint): bigint =>
	u < 1n << 32n ? BigInt.asIntN(32, u) : BigInt.asIntN(64, u);

// Office also accepts U+180E, formerly in Unicode White_Space, but not the BOM.
const NUMERIC_BLANK = /[\p{White_Space}\u180E]/u;
const isBlank = (c: string): boolean => NUMERIC_BLANK.test(c);

function trimBlanks(s: string): string {
	let a = 0;
	let b = s.length;
	while (a < b && isBlank(s[a] as string)) a++;
	while (b > a && isBlank(s[b - 1] as string)) b--;
	return a === 0 && b === s.length ? s : s.slice(a, b);
}

const isDigit = (c: number): boolean => c >= 48 && c <= 57;

/** A grouping symbol followed by a digit at `i`. */
const isGroup = (text: string, i: number, sep: string): boolean =>
	sep !== '' && text.startsWith(sep, i) && isDigit(text.charCodeAt(i + sep.length));

/** Scans `[int][dec frac][E[+-]exp]` with grouping between integer digits; undefined if malformed. */
function scanDigits(
	text: string,
	loc: VbaLocale,
	neg: boolean,
	prefix = false,
): ParsedNum | undefined {
	const sep = loc.thousands;
	const dec = loc.decimal;
	let i = 0;
	let kept = '';
	let sticky = false;
	let first: number | undefined; // place of the first significant digit
	let last = 0; // place of the last kept digit
	let intDigits = 0;
	let fracDigits = 0;
	const take = (place: number, d: string): void => {
		if (first === undefined) {
			if (d === '0') return;
			first = place;
		}
		if (kept.length < KEEP_DIGITS) {
			kept += d;
			last = place;
		} else if (d !== '0') sticky = true;
	};
	// Integer digits (grouping symbols allowed between them): count them first, so each digit's
	// place is known, then take them in a second pass over the same characters.
	const intStart = i;
	for (; i < text.length; i++) {
		if (isDigit(text.charCodeAt(i))) intDigits++;
		else if (
			intDigits > 0 &&
			(prefix ? sep !== '' && text.startsWith(sep, i) : isGroup(text, i, sep))
		)
			i += sep.length - 1;
		else break;
	}
	for (let k = intStart, place = intDigits - 1; k < i; k++) {
		if (isDigit(text.charCodeAt(k))) take(place--, text[k] as string);
		else k += sep.length - 1;
	}
	if (dec !== '' && text.startsWith(dec, i)) {
		i += dec.length;
		for (; i < text.length && isDigit(text.charCodeAt(i)); i++) {
			fracDigits++;
			take(-fracDigits, text[i] as string);
		}
	}
	if (intDigits === 0 && fracDigits === 0) return undefined;
	let exp = 0;
	if (i < text.length && 'eEdD'.includes(text[i] as string)) {
		i++;
		let expNeg = false;
		if (text[i] === '+' || text[i] === '-') {
			expNeg = text[i] === '-';
			i++;
		}
		const start = i;
		for (; i < text.length && isDigit(text.charCodeAt(i)); i++) {
			if (exp < MAX_EXPONENT) exp = Math.min(exp * 10 + (text.charCodeAt(i) - 48), MAX_EXPONENT);
		}
		if (i === start && !prefix) return undefined;
		if (expNeg) exp = -exp;
	}
	if (!prefix && i !== text.length) return undefined;
	if (first === undefined) {
		const order = 1 + exp - fracDigits;
		return neg ? { m: 0n, s: 0, order, negativeZero: true } : { m: 0n, s: 0, order };
	}
	let digits = kept;
	let lastPlace = last;
	if (sticky) {
		digits += '1';
		lastPlace -= 1;
	}
	const m = BigInt(digits);
	return { m: neg ? -m : m, s: -(lastPlace + exp), order: first + 1 + exp };
}

/** Plain Basic CInt accepts a decimal prefix and ignores the suffix. For
 * radix input it validates the entire alphanumeric token, including zeros
 * before the first significant digit, before accepting any of its digits. */
export function basicIntegerPrefix(input: string, loc: VbaLocale): ParsedNum | undefined {
	const text = input.trimStart();
	if (text.startsWith('&')) {
		const radix = /^&([ho])([a-z0-9]{1,11})(?![a-z0-9])/i.exec(text);
		if (!radix || (radix[1]?.toLowerCase() === 'h' && radix[0].length > 10)) return undefined;
		return parseRadix(radix[0]);
	}
	const negative = text.startsWith('-');
	const signed = negative || text.startsWith('+');
	if (!signed && !isDigit(text.charCodeAt(0))) return undefined;
	const body = signed ? text.slice(1) : text;
	return scanDigits(body, loc, negative, true);
}

/**
 * Parses a numeric-coercion string: `[WS] [sign [WS]] number [exponent] [WS]`, where the number
 * may carry the locale's grouping and currency symbols, parentheses for negatives, or a trailing
 * sign. The exponent is written without spaces ("1 E 5" is not a number). Undefined when the text
 * is not a number.
 */
export function parseNum(input: string, loc: VbaLocale): ParsedNum | undefined {
	// Excel's numeric BSTR coercion reads only the prefix before the first NUL.
	const end = input.indexOf('\0');
	let text = trimBlanks(end < 0 ? input : input.slice(0, end));
	if (text === '') return undefined;
	if (text.startsWith('&')) return parseRadix(text);
	let neg = false;
	let signed = false;
	if (text.startsWith('(') && text.endsWith(')')) {
		neg = true;
		signed = true;
		text = trimBlanks(text.slice(1, -1));
	}
	const stripCurrency = (): void => {
		const sym = loc.currencySymbol;
		if (!sym) return;
		if (text.startsWith(sym)) text = trimBlanks(text.slice(sym.length));
		else if (text.endsWith(sym)) text = trimBlanks(text.slice(0, -sym.length));
	};
	stripCurrency();
	if (!signed && (text.startsWith('-') || text.startsWith('+'))) {
		neg = text.startsWith('-');
		signed = true;
		text = trimBlanks(text.slice(1));
		stripCurrency();
	}
	if (!signed && (text.endsWith('-') || text.endsWith('+'))) {
		neg = text.endsWith('-');
		text = trimBlanks(text.slice(0, -1));
		stripCurrency();
	}
	return scanDigits(text, loc, neg);
}

/**
 * Excel scales an all-zero decimal mantissa differently once the effective exponent
 * reaches 256 in either direction. The scaling depends on the fractional digit count
 * too. Only floating destinations see these values. Integer and fixed-point conversions
 * still use the exact mantissa. Exponents above 308 are rejected by the caller.
 */
export function floatingZero(exponent: number, negative: boolean): number {
	const sign = negative ? -1 : 1;
	if (exponent >= 256 && exponent <= 308) return sign * 2 ** -767;
	if (exponent <= -256 && exponent >= -350) {
		// Scale exactly before rounding. The unscaled 2^1025 exceeds Double's range.
		return sign * Number.parseFloat(`${1n << 1025n}e${exponent}`);
	}
	return negative ? -0 : 0;
}

/** The nearest double to a parsed number (radix text as a signed 32- or 64-bit value). */
export function parsedToNumber(p: ParsedNum): number {
	if (p.radix) return Number(radixSigned(p.m));
	if (p.m === 0n) return floatingZero(p.order - 1, p.negativeZero === true);
	return Number.parseFloat(`${p.m}e${-p.s}`);
}

/** The order a Double accepts (Office: "0E308" parses, "0E309" overflows). */
export const DOUBLE_ORDER = 309;

/** True when the text converts to a finite Double: what IsNumeric tests for a String. */
export function parsesAsDouble(p: ParsedNum | undefined): boolean {
	if (!p || p.radixOverflow) return false;
	if (p.radix) return true;
	return p.order <= DOUBLE_ORDER && Number.isFinite(parsedToNumber(p));
}
