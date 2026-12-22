// The value conversions Format shares, the named formats ("Currency", "Short Date", "Yes/No", ...)
// and the number bodies FormatNumber, FormatCurrency and FormatPercent build.
import { scalar, toDbl, toStr } from './coerce';
import { parseDate } from './date-text';
import { exactOfFloat, roundExact, digitsOf, isZero, type Exact } from './format-number';
import {
	generalDate,
	longDate,
	longTime,
	renderDate,
	renderPattern,
	shortDate,
} from './format-date';
import { currentYear, type VbaEnv } from './env';
import type { VbaLocale } from './locale';
import { parseNum, parsedToNumber } from './numparse';
import type { Value } from './value';

/** An infinite or NaN value (read from a file) has no digits: Format shows it as CStr does. */
const finite = (x: number, digits: number): Exact | undefined =>
	Number.isFinite(x) ? exactOfFloat(x, digits) : undefined;

/** The exact decimal digits Format works from, or undefined for a value that is not a finite number. */
export function exactOf(v: Value, env: VbaEnv): Exact | undefined {
	v = v.vt === 9 ? scalar(v) : v;
	switch (v.vt) {
		case 11:
			return { neg: v.v, m: v.v ? 1n : 0n, s: 0 };
		case 2:
		case 3:
		case 17:
			return { neg: v.v < 0, m: BigInt(Math.abs(v.v)), s: 0 };
		case 20:
			return { neg: v.v < 0n, m: v.v < 0n ? -v.v : v.v, s: 0 };
		case 6:
			return { neg: v.v < 0n, m: v.v < 0n ? -v.v : v.v, s: 4 };
		case 14:
			return { neg: v.v < 0n, m: v.v < 0n ? -v.v : v.v, s: v.s };
		case 4:
			return finite(v.v, 7);
		case 5:
		case 7:
			return finite(v.v, 15);
		case 8: {
			const p = parseNum(v.v, env.locale);
			return p ? finite(parsedToNumber(p), 15) : undefined;
		}
		default:
			return undefined;
	}
}

/** A value read as a date serial for a date format, or undefined when it is not one. */
export function serialOf(v: Value, env: VbaEnv): number | undefined {
	v = v.vt === 9 ? scalar(v) : v;
	if (v.vt === 0 || v.vt === 1 || v.vt === 10 || v.vt === 8192 || v.vt === 36) return undefined;
	if (v.vt === 8) {
		const d = parseDate(v.v, env.locale, currentYear(env));
		if (d !== undefined) return d;
		const p = parseNum(v.v, env.locale);
		return p ? parsedToNumber(p) : undefined;
	}
	return toDbl(v, env);
}

/** Integer digits with the regional grouping symbol every three digits. */
const group = (int: string, sep: string): string => int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);

/** The body of FormatNumber: rounded digits without a sign. */
export function numberBody(
	e: Exact,
	digits: number,
	leading: boolean,
	grouped: boolean,
	loc: VbaLocale,
	point = digits > 0,
): string {
	const r = roundExact(e, digits);
	const { int, frac } = digitsOf(r);
	const head = int === '' ? (leading ? '0' : '') : grouped ? group(int, loc.thousands) : int;
	return point ? `${head}${loc.decimal}${frac.padEnd(digits, '0')}` : head || '0';
}

/** True when the value rounds to zero at `digits` decimals (no minus sign is shown then). */
export const roundsToZero = (e: Exact, digits: number): boolean => isZero(roundExact(e, digits));

const POSITIVE = ['$n', 'n$', '$ n', 'n $'];
const NEGATIVE = [
	'($n)',
	'-$n',
	'$-n',
	'$n-',
	'(n$)',
	'-n$',
	'n-$',
	'n$-',
	'-n $',
	'-$ n',
	'n $-',
	'$ n-',
	'$ -n',
	'n- $',
	'($ n)',
	'(n $)',
];

/**
 * Places a currency symbol around a number body. `parens`: -2 the regional negative pattern,
 * -1 parentheses, 0 a minus sign.
 */
export function currencyText(
	body: string,
	negative: boolean,
	parens: number,
	loc: VbaLocale,
): string {
	const sym = loc.currencySymbol;
	const pos = POSITIVE[loc.currencyPositive] ?? '$n';
	let pattern = pos;
	if (negative) {
		const regional = NEGATIVE[loc.currencyNegative] ?? '($n)';
		if (parens === -2) pattern = regional;
		else if (parens === -1) pattern = `(${pos})`;
		else
			pattern = regional.includes('(')
				? (['-$n', '-n$', '-$ n', '-n $'][loc.currencyPositive] ?? '-$n')
				: regional;
	}
	return pattern.replace('$', () => sym).replace('n', () => body);
}

const quote = (s: string): string => `"${s.replaceAll('"', '')}"`;

/**
 * The custom format a named number format stands for, or the boolean words of Yes/No, True/False
 * and On/Off. Undefined for any other name.
 */
export function namedNumberFormat(
	name: string,
	loc: VbaLocale,
): string | readonly [string, string] | undefined {
	const decimals = (n: number): string => (n > 0 ? `.${'0'.repeat(n)}` : '');
	switch (name) {
		case 'currency': {
			const body = `#,##0${decimals(loc.currencyDigits)}`;
			const pos = currencyText(body, false, -2, loc).replace(
				loc.currencySymbol,
				quote(loc.currencySymbol),
			);
			const neg = currencyText(body, true, -2, loc).replace(
				loc.currencySymbol,
				quote(loc.currencySymbol),
			);
			return `${pos};${neg}`;
		}
		case 'fixed':
			return `0${decimals(loc.digits)}`;
		case 'standard':
			return `#,##0${decimals(loc.digits)}`;
		case 'percent':
			return '0.00%';
		case 'scientific':
			return '0.00E+00';
		case 'yes/no':
			return ['Yes', 'No'];
		case 'true/false':
			return ['True', 'False'];
		case 'on/off':
			return ['On', 'Off'];
		default:
			return undefined;
	}
}

/** Named formats that read dates. */
export function namedDate(name: string, serial: number, loc: VbaLocale): string | undefined {
	const opts = { firstDay: 1, firstWeek: 1 };
	switch (name) {
		case 'general date':
			return generalDate(serial, loc);
		case 'long date':
			return longDate(serial, loc);
		case 'medium date':
			return renderPattern(serial, loc.mediumDate, loc);
		case 'short date':
			return shortDate(serial, loc);
		case 'long time':
			return longTime(serial, loc);
		case 'medium time':
			return renderDate(serial, 'hh:mm AM/PM', loc, opts);
		case 'short time':
			return renderDate(serial, 'hh:mm', loc, opts);
		default:
			return undefined;
	}
}

export const NUMBER_NAMES = new Set([
	'general number',
	'currency',
	'fixed',
	'standard',
	'percent',
	'scientific',
	'yes/no',
	'true/false',
	'on/off',
]);
export const DATE_NAMES = new Set([
	'general date',
	'long date',
	'medium date',
	'short date',
	'long time',
	'medium time',
	'short time',
]);

/** General Number: CStr of the number the value reads as. */
export function generalNumber(v: Value, env: VbaEnv): string {
	if (v.vt === 11) return v.v ? '-1' : '0';
	if (v.vt === 7) return toStr({ vt: 5, v: v.v }, env);
	if (v.vt === 8) {
		const p = parseNum(v.v, env.locale);
		return p ? toStr({ vt: 5, v: parsedToNumber(p) }, env) : v.v;
	}
	return toStr(v, env);
}
