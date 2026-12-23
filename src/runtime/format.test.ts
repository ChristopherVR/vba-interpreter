// Format behaviour that the Excel captures (office-capture/expected/format.json) cannot pin
// down: other regional settings, the pure core, and the limits on pathological formats.
import { describe, expect, it } from 'vitest';
import { VbaRuntimeError } from './errors';
import {
	format,
	formatCurrency,
	formatDateTime,
	formatNumber,
	formatPercent,
	formatS,
	formatValue,
} from './format';
import { digitsOf, exactOfFloat, roundExact, shift } from './format-number';
import { renderString } from './format-string';
import { formatKind, lexSection, splitSections } from './format-tokens';
import { makeLimits } from './limits';
import { makeLocale } from './locale';
import { DEFAULT_ENV, makeEnv, type VbaEnv } from './env';
import { EMPTY, NULL, vCur, vDate, vDbl, vDec, vInt, vStr, type Value } from './value';

const s = (v: Value): unknown => (v as { v?: unknown }).v;
const errOf = (fn: () => unknown): number | undefined => {
	try {
		fn();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};

const DE: VbaEnv = makeEnv({
	locale: makeLocale({
		tag: 'de-DE',
		decimal: ',',
		thousands: '.',
		dateSep: '.',
		shortDate: 'dd.mm.yyyy',
		dateOrder: 'dmy',
		currencySymbol: 'EUR',
		currencyPositive: 3,
		currencyNegative: 8,
	}),
});

describe('format tokens', () => {
	it('splits sections outside quotes and escapes', () => {
		expect(splitSections('0;"a;b";\\;0')).toEqual(['0', '"a;b"', '\\;0']);
		expect(lexSection('"x"\\y0')).toEqual([
			{ c: 'x', lit: true },
			{ c: 'y', lit: true },
			{ c: '0', lit: false },
		]);
	});

	it('classifies formats by their placeholders', () => {
		const kind = (f: string): string => formatKind(splitSections(f).map(lexSection));
		expect(kind('#,##0.00')).toBe('number');
		expect(kind('yyyy-mm-dd')).toBe('date');
		expect(kind('h:mm AM/PM')).toBe('date');
		expect(kind('@@@')).toBe('string');
		expect(kind('>')).toBe('string');
		expect(kind('"d"0')).toBe('number');
	});
});

describe('exact digits', () => {
	it('reads a Double at 15 significant digits and rounds half away from zero', () => {
		expect(digitsOf(roundExact(exactOfFloat(2.675, 15), 2))).toEqual({ int: '2', frac: '68' });
		expect(digitsOf(roundExact(exactOfFloat(0.125, 15), 2))).toEqual({ int: '', frac: '13' });
		expect(digitsOf(exactOfFloat(1e20, 15))).toEqual({ int: '100000000000000000000', frac: '' });
	});

	it('scales by powers of ten without losing digits', () => {
		expect(digitsOf(roundExact(shift(exactOfFloat(1.5, 15), 2), 0))).toEqual({
			int: '150',
			frac: '',
		});
		expect(digitsOf(roundExact(shift(exactOfFloat(1500, 15), -3), 3))).toEqual({
			int: '1',
			frac: '500',
		});
	});
});

describe('formatValue', () => {
	it.each([
		['0E+', '125E+'],
		['0E-', '125E-'],
		['0.00e+', '125.00e+'],
		['0e-"0"', '125e-0'],
		['0E+\\#', '125E+#'],
		['0E+00', '1E+02'],
		['0.00e-00', '1.25e02'],
	] as const)('formats 125 with %s', (fmt, expected) => {
		expect(formatValue(vDbl(125), fmt, 1, 1)).toBe(expected);
	});

	it.each([
		[45657.99999, '2024-12-31 3 53'],
		[45657.999999999, '2025-01-01 4 1'],
		[45297.999999999, '2024-01-07 1 2'],
		[-7.999999999, '1899-12-24 1 52'],
	] as const)(
		'uses the same rounded day for the date, weekday and week at %s',
		(serial, expected) => {
			expect(formatValue(vDate(serial), 'yyyy-mm-dd w ww', 1, 1)).toBe(expected);
		},
	);

	it('formats numbers, dates and strings from plain arguments', () => {
		expect(formatValue(vDbl(1234.5), '#,##0.00', 1, 1, DEFAULT_ENV)).toBe('1,234.50');
		expect(formatValue(vDate(45351), 'yyyy-mm-dd', 1, 1, DEFAULT_ENV)).toBe('2024-02-29');
		expect(formatValue(vStr('abc'), '>@@@@', 1, 1, DEFAULT_ENV)).toBe(' ABC');
	});

	it('keeps Currency and Decimal exact', () => {
		expect(formatValue(vCur(123456789012345678n), '0.0000', 1, 1, DEFAULT_ENV)).toBe(
			'12345678901234.5678',
		);
		expect(formatValue(vDec(12345678901234567890125n, 3), '0.00', 1, 1, DEFAULT_ENV)).toBe(
			'12345678901234567890.13',
		);
	});

	it('rejects arrays and records with Type mismatch', () => {
		expect(errOf(() => formatValue({ vt: 8192 } as unknown as Value, '0', 1, 1, DEFAULT_ENV))).toBe(
			13,
		);
	});
});

describe('regional settings', () => {
	it('uses the decimal and grouping symbols of the locale', () => {
		expect(s(format(vDbl(1234.5), vStr('#,##0.00'), undefined, undefined, DE))).toBe('1.234,50');
		expect(s(format(vDbl(1234.5), vStr('Standard'), undefined, undefined, DE))).toBe('1.234,50');
		expect(s(formatNumber(vDbl(-1234.5), undefined, undefined, undefined, undefined, DE))).toBe(
			'-1.234,50',
		);
	});

	it('places the currency symbol by the regional patterns', () => {
		expect(s(formatCurrency(vDbl(1234.5), undefined, undefined, undefined, undefined, DE))).toBe(
			'1.234,50 EUR',
		);
		expect(s(formatCurrency(vDbl(-1234.5), undefined, undefined, undefined, undefined, DE))).toBe(
			'-1.234,50 EUR',
		);
		expect(s(format(vDbl(-2), vStr('Currency'), undefined, undefined, DE))).toBe('-2,00 EUR');
	});

	it('maps "/" and ":" to the regional separators', () => {
		const d = vDate(45351.5);
		expect(s(format(d, vStr('dd/mm/yyyy'), undefined, undefined, DE))).toBe('29.02.2024');
		expect(s(format(d, vStr('dd\\/mm'), undefined, undefined, DE))).toBe('29/02');
		expect(s(format(d, vStr('Short Date'), undefined, undefined, DE))).toBe('29.02.2024');
		expect(s(formatDateTime(d, vInt(2), DE))).toBe('29.02.2024');
	});
});

describe('Format arguments', () => {
	it('returns "" for Empty and Null without a fourth section', () => {
		expect(s(format(NULL, vStr('0.00')))).toBe('');
		expect(s(format(EMPTY))).toBe('');
		expect(s(format(NULL, vStr('0;0;0;"none"')))).toBe('none');
		expect(s(formatS(NULL))).toBe('');
	});

	it('validates firstdayofweek and firstweekofyear', () => {
		expect(errOf(() => format(vDate(1), vStr('ww'), vInt(8)))).toBe(5);
		expect(errOf(() => format(vDate(1), vStr('ww'), vInt(1), vInt(4)))).toBe(5);
	});

	it('validates the FormatNumber family', () => {
		expect(errOf(() => formatNumber(vDbl(1), vInt(-2)))).toBe(5);
		expect(errOf(() => formatPercent(vStr('abc')))).toBe(13);
		expect(errOf(() => formatDateTime(vDate(1), vInt(5)))).toBe(5);
		expect(s(formatPercent(vDbl(0.125), vInt(1)))).toBe('12.5%');
	});
});

describe('string formats', () => {
	it('fills from the right by default and from the left after "!"', () => {
		const lex = (f: string) => lexSection(f);
		expect(renderString('ab', lex('@@@@'))).toBe('  ab');
		expect(renderString('ab', lex('!@@@@'))).toBe('ab  ');
		expect(renderString('abcdef', lex('@@'))).toBe('abcdef');
		expect(renderString('abcdef', lex('!@@'))).toBe('ef');
		expect(renderString('ab', lex('&&&&'))).toBe('ab');
	});
});

describe('limits', () => {
	it('formats long runs of placeholders in linear time', () => {
		const zeros = '0'.repeat(200_000);
		const started = performance.now();
		expect(formatValue(vDbl(1.5), `0.${zeros}`, 1, 1, DEFAULT_ENV)).toHaveLength(200_002);
		expect(formatValue(vDbl(1.5), `${zeros}`, 1, 1, DEFAULT_ENV)).toHaveLength(200_000);
		expect(
			formatValue(vDate(45351), 'd'.repeat(200_000), 1, 1, DEFAULT_ENV).length,
		).toBeGreaterThan(0);
		expect(formatValue(vStr('x'), '@'.repeat(200_000), 1, 1, DEFAULT_ENV)).toHaveLength(200_000);
		expect(performance.now() - started).toBeLessThan(5_000);
	});

	it('raises Out of string space past the string limit', () => {
		const small = makeLimits({ maxStringLength: 100 });
		expect(
			errOf(() => formatValue(vDbl(1), '0'.repeat(101), 1, 1, makeEnv({ limits: small }))),
		).toBe(14);
		expect(
			errOf(() => formatValue(vStr('x'), '@'.repeat(101), 1, 1, makeEnv({ limits: small }))),
		).toBe(14);
		const env: VbaEnv = makeEnv({ limits: small });
		expect(
			errOf(() => formatNumber(vDbl(1), vInt(200), undefined, undefined, undefined, env)),
		).toBe(14);
	});

	it('uses only the first section for date/time formats across negative, zero and positive serials', () => {
		// Observed on desktop Excel 16.0.20625: date/time formats do not select sections 2 or 3.
		expect(formatValue(vDbl(5), 'pos;neg;zero;null', 1, 1, DEFAULT_ENV)).toBe('po0');
		expect(formatValue(vDbl(-5), 'pos;neg;zero;null', 1, 1, DEFAULT_ENV)).toBe('po0');
		expect(formatValue(vDbl(0), 'pos;neg;zero;null', 1, 1, DEFAULT_ENV)).toBe('po0');
		expect(formatValue(vDbl(-5), 'yyyy;neg', 1, 1, DEFAULT_ENV)).toBe('1899');
		expect(formatValue(vDbl(0), 'yyyy;neg', 1, 1, DEFAULT_ENV)).toBe('1899');
	});

	it('pairs 12-hour h tokens with AM/PM as Excel does', () => {
		// Observed on desktop Excel 16.0.20625.
		const afternoon = vDbl(45356 + (15 * 60 + 5) / 1440);
		expect(formatValue(afternoon, 'h AM/PM', 1, 1, DEFAULT_ENV)).toBe('3 PM');
		expect(formatValue(afternoon, 'AM/PM h', 1, 1, DEFAULT_ENV)).toBe('PM 3');
		expect(formatValue(afternoon, 'h h AM/PM', 1, 1, DEFAULT_ENV)).toBe('15 3 PM');
		expect(formatValue(afternoon, 'h AM/PM h', 1, 1, DEFAULT_ENV)).toBe('3 PM 3');
		expect(formatValue(afternoon, 'h AM/PM h AM/PM', 1, 1, DEFAULT_ENV)).toBe('3 PM 15 PM');
		expect(formatValue(afternoon, 'h | h AM/PM | h', 1, 1, DEFAULT_ENV)).toBe('15 | 3 PM | 3');
		expect(formatValue(afternoon, 'AM/PM h | h', 1, 1, DEFAULT_ENV)).toBe('PM 3 | 3');
		expect(formatValue(afternoon, 'h:nn AM/PM | h:nn am/pm', 1, 1, DEFAULT_ENV)).toBe(
			'3:05 PM | 15:05 pm',
		);
	});

	it('raises Overflow instead of scaling by thousands of "%" signs', () => {
		expect(errOf(() => formatValue(vDbl(1), `0${'%'.repeat(5_000)}`, 1, 1, DEFAULT_ENV))).toBe(6);
	});
});
