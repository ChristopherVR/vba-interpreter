// Custom number formats: 0 # . , % E+ E- e+ e- and literals. Values are formatted from their exact
// decimal digits (a Double's 15 significant digits, a Single's 7, Currency and Decimal exactly),
// rounded half away from zero, as VBA's Format does.
import { VbaRuntimeError } from './errors';
import { checkStringLength, DEFAULT_LIMITS, type VbaLimits } from './limits';
import type { VbaLocale } from './locale';
import type { FmtChar } from './format-tokens';

/** |value| = m / 10^s with m >= 0. */
export interface Exact {
	readonly neg: boolean;
	readonly m: bigint;
	readonly s: number;
}

const TEN = 10n;
const pow10 = (n: number): bigint => TEN ** BigInt(n);

/** The exact digits of a float at `digits` significant digits. */
export function exactOfFloat(x: number, digits: number): Exact {
	if (x === 0 || !Number.isFinite(x)) return { neg: false, m: 0n, s: 0 };
	const [mant = '0', exp = '0'] = Math.abs(x)
		.toExponential(digits - 1)
		.split('e');
	const m = BigInt(mant.replace('.', ''));
	const s = digits - 1 - Number(exp);
	return s >= 0 ? { neg: x < 0, m, s } : { neg: x < 0, m: m * pow10(-s), s: 0 };
}

export const isZero = (e: Exact): boolean => e.m === 0n;

/** Scaling beyond this many digits (a format full of "%") raises Overflow instead of allocating. */
const MAX_SHIFT = 4096;

/** Multiplies by 10^k (k may be negative: a division that keeps every digit). */
export function shift(e: Exact, k: number): Exact {
	const s = e.s - k;
	if (s >= 0) return { ...e, s };
	if (-s > MAX_SHIFT) throw new VbaRuntimeError(6);
	return { ...e, m: e.m * pow10(-s), s: 0 };
}

/**
 * Rounds half away from zero to at most `places` decimals. A value with fewer decimals is
 * returned as it is: callers pad the fraction digits, so a long run of placeholders never
 * builds a huge bigint.
 */
export function roundExact(e: Exact, places: number): Exact {
	if (e.s <= places) return e;
	const div = pow10(e.s - places);
	let q = e.m / div;
	if ((e.m % div) * 2n >= div) q += 1n;
	return { ...e, m: q, s: places };
}

/** Splits a rounded value into integer digits (no leading zeros, "" for 0) and fraction digits. */
export function digitsOf(e: Exact): { int: string; frac: string } {
	const text = e.m.toString().padStart(e.s + 1, '0');
	const int = text.slice(0, text.length - e.s).replace(/^0+/, '');
	return { int, frac: e.s > 0 ? text.slice(text.length - e.s) : '' };
}

type Item =
	| { k: 'digit'; c: '0' | '#' }
	| { k: 'dot' }
	| { k: 'comma' }
	| { k: 'exp'; c: string; sign: '+' | '-' }
	| { k: 'lit'; s: string };

/** A parsed number section. */
export interface NumberSection {
	readonly items: readonly Item[];
	readonly percent: number;
	readonly scale: number;
	readonly group: boolean;
	readonly hasDot: boolean;
	readonly fracDigits: number;
	readonly intDigits: number;
	readonly exp: boolean;
	/** True when the section is empty (it then falls back to the first section). */
	readonly empty: boolean;
}

export function parseNumberSection(chars: readonly FmtChar[]): NumberSection {
	const items: Item[] = [];
	let percent = 0;
	let dotSeen = false;
	let expSeen = false;
	let remainingDigits = chars.reduce(
		(count, ch) => count + Number(!ch.lit && (ch.c === '0' || ch.c === '#')),
		0,
	);
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i] as FmtChar;
		const next = chars[i + 1];
		if (ch.lit) items.push({ k: 'lit', s: ch.c });
		else if (ch.c === '0' || ch.c === '#') {
			items.push({ k: 'digit', c: ch.c });
			remainingDigits--;
		} else if (ch.c === '.') {
			items.push(dotSeen || expSeen ? { k: 'lit', s: '.' } : { k: 'dot' });
			dotSeen = true;
		} else if (ch.c === ',') items.push({ k: 'comma' });
		else if (
			(ch.c === 'E' || ch.c === 'e') &&
			next &&
			!next.lit &&
			(next.c === '+' || next.c === '-') &&
			!expSeen &&
			remainingDigits > 0
		) {
			expSeen = true;
			items.push({ k: 'exp', c: ch.c, sign: next.c as '+' | '-' });
			i++;
		} else {
			if (ch.c === '%') percent++;
			items.push({ k: 'lit', s: ch.c });
		}
	}
	const expAt = items.findIndex((x) => x.k === 'exp');
	const mantissa = expAt < 0 ? items : items.slice(0, expAt);
	const dotAt = mantissa.findIndex((x) => x.k === 'dot');
	const intPart = dotAt < 0 ? mantissa : mantissa.slice(0, dotAt);
	const fracPart = dotAt < 0 ? [] : mantissa.slice(dotAt + 1);
	const digitIdx = intPart.flatMap((x, i) => (x.k === 'digit' ? [i] : []));
	const firstDigit = digitIdx[0] ?? -1;
	const lastDigit = digitIdx.at(-1) ?? -1;
	let group = false;
	let scale = 0;
	intPart.forEach((x, i) => {
		if (x.k !== 'comma') return;
		if (i > firstDigit && i < lastDigit && firstDigit >= 0) group = true;
		else if (i > lastDigit && lastDigit >= 0) scale++;
	});
	return {
		items: items.filter((x) => x.k !== 'comma'),
		percent,
		scale,
		group,
		hasDot: dotAt >= 0,
		fracDigits: fracPart.filter((x) => x.k === 'digit').length,
		intDigits: digitIdx.length,
		exp: expAt >= 0,
		empty: chars.length === 0,
	};
}

/** Applies the section's % and thousands scaling, then rounds to its displayed precision. */
export function prepare(sec: NumberSection, e: Exact): Exact {
	const scaled = shift(e, 2 * sec.percent - 3 * sec.scale);
	return sec.exp ? scaled : roundExact(scaled, sec.fracDigits);
}

/** Renders a value (already prepared) with a section. The sign is the caller's. */
export function renderNumber(
	sec: NumberSection,
	e: Exact,
	loc: VbaLocale,
	limits: VbaLimits = DEFAULT_LIMITS,
): string {
	let int: string;
	let frac: string;
	let exponent = 0;
	if (sec.exp) ({ int, frac, exponent } = mantissa(e, sec.intDigits, sec.fracDigits));
	else ({ int, frac } = digitsOf(e));
	checkStringLength(int.length + sec.items.length, limits);
	const out: string[] = [];
	const mant = sec.exp
		? sec.items.slice(
				0,
				sec.items.findIndex((x) => x.k === 'exp'),
			)
		: sec.items;
	const dotAt = mant.findIndex((x) => x.k === 'dot');
	const intItems = dotAt < 0 ? mant : mant.slice(0, dotAt);
	out.push(renderInt(intItems, int, sec.group, sec.exp, loc));
	// Without integer placeholders the integer digits still precede the decimal point (".00").
	if (dotAt >= 0 && !intItems.some((x) => x.k === 'digit')) out.push(int);
	if (dotAt >= 0) {
		out.push(loc.decimal);
		out.push(renderFrac(mant.slice(dotAt + 1), frac));
	}
	if (sec.exp)
		out.push(renderExp(sec.items.slice(sec.items.findIndex((x) => x.k === 'exp')), exponent));
	return out.join('');
}

function renderInt(
	items: readonly Item[],
	int: string,
	group: boolean,
	sci: boolean,
	loc: VbaLocale,
): string {
	const firstDigit = items.findIndex((x) => x.k === 'digit');
	let rest = int;
	let emitted = 0;
	// Built right to left, reversed at the end.
	const out: string[] = [];
	const put = (d: string): void => {
		for (let k = d.length - 1; k >= 0; k--) {
			if (group && emitted > 0 && emitted % 3 === 0) out.push(loc.thousands);
			out.push(d[k] as string);
			emitted++;
		}
	};
	for (let i = items.length - 1; i >= 0; i--) {
		const x = items[i] as Item;
		if (x.k === 'lit') out.push(x.s);
		else if (x.k === 'digit') {
			if (i === firstDigit) {
				if (rest.length > 0) put(rest);
				else if (x.c === '0' || sci) put('0');
				rest = '';
			} else if (rest.length > 0) {
				put(rest.slice(-1));
				rest = rest.slice(0, -1);
			} else if (x.c === '0' || sci) put('0');
		}
	}
	return out.reverse().join('');
}

function renderFrac(items: readonly Item[], frac: string): string {
	const digits = items.filter((x) => x.k === 'digit') as { k: 'digit'; c: '0' | '#' }[];
	// Trailing zeros in "#" positions are dropped.
	let keep = digits.length;
	while (keep > 0 && digits[keep - 1]?.c === '#' && (frac[keep - 1] ?? '0') === '0') keep--;
	const out: string[] = [];
	let d = 0;
	for (const x of items) {
		if (x.k === 'lit') out.push(x.s);
		else if (x.k === 'digit') {
			if (d < keep) out.push(frac[d] ?? '0');
			d++;
		}
	}
	return out.join('');
}

function renderExp(items: readonly Item[], exponent: number): string {
	const head = items[0] as { k: 'exp'; c: string; sign: '+' | '-' };
	const sign = exponent < 0 ? '-' : head.sign === '+' ? '+' : '';
	const tail = items.slice(1);
	const zeros = tail.filter((x) => x.k === 'digit' && x.c === '0').length;
	let digits = Math.abs(exponent).toString().padStart(Math.max(zeros, 1), '0');
	const out = [`${head.c}${sign}`];
	let placed = false;
	for (const x of tail) {
		if (x.k === 'lit') out.push(x.s);
		else if (x.k === 'digit' && !placed) {
			out.push(digits);
			digits = '';
			placed = true;
		}
	}
	if (!placed) out.push(digits);
	return out.join('');
}

/** The mantissa digits and exponent of a value shown with `n` integer and `f` fraction digits. */
function mantissa(e: Exact, n: number, f: number): { int: string; frac: string; exponent: number } {
	const width = Math.max(n, 1);
	if (e.m === 0n) return { int: '0'.repeat(width), frac: '0'.repeat(f), exponent: 0 };
	const text = e.m.toString();
	let exponent = text.length - e.s - width;
	// Round the digit string to width + f significant digits.
	let digits = roundDigits(text, width + f);
	if (digits.length > width + f) {
		exponent++;
		digits = digits.slice(0, width + f);
	}
	digits = digits.padEnd(width + f, '0');
	return { int: digits.slice(0, width), frac: digits.slice(width), exponent };
}

function roundDigits(text: string, keep: number): string {
	if (text.length <= keep) return text;
	const head = BigInt(text.slice(0, keep) || '0');
	const up = (text[keep] ?? '0') >= '5';
	const r = (up ? head + 1n : head).toString();
	return keep === 0 ? (up ? '1' : '') : r;
}
