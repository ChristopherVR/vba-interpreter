import { describe, expect, it } from 'vitest';
import { partsToSerial } from './date-serial';
import { formatDatePattern, parseDate, windowYear } from './date-text';
import { dateAdd, dateDiff, datePart } from './datetime-calc';
import { date, dateS, dateSerial, now, time, timer, timeS, timeSerial, weekday } from './datetime';
import { VbaRuntimeError } from './errors';
import { DEFAULT_ENV, fixedUtcOffset } from './env';
import * as conversion from './conversion';
import { cDate, TYPED_CONVERSIONS } from './conversion';
import { isDate } from './information';
import { EN_US } from './locale';
import { createSession } from './session';
import { jsDateToSerial, NULL, vBool, vDate, vDbl, vInt, vStr, type Value } from './value';
import { weekOfYear } from './week';

const num = (v: Value): number => (v as { v: number }).v;
const code = (f: () => unknown): number | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};
const ses = createSession({ clock: () => new Date(2024, 1, 29, 13, 4, 5, 678) });

describe('the session clock', () => {
	it('reads Now, Date, Time and Timer from the session', () => {
		expect(num(now(ses))).toBeCloseTo(partsToSerial(2024, 2, 29, 13, 4, 5), 9);
		expect(num(date(ses))).toBe(partsToSerial(2024, 2, 29));
		expect(num(time(ses))).toBeCloseTo((13 * 3600 + 4 * 60 + 5) / 86_400, 12);
		expect(num(timer(ses))).toBeCloseTo(13 * 3600 + 4 * 60 + 5.67, 2);
		expect((dateS(ses) as { v: string }).v).toBe('02-29-2024');
		expect((timeS(ses) as { v: string }).v).toBe('13:04:05');
	});
});

describe('the year window', () => {
	it('maps two-digit and negative years as DateSerial does', () => {
		expect(windowYear(0)).toBe(2000);
		expect(windowYear(49)).toBe(2049);
		expect(windowYear(50)).toBe(1950);
		expect(windowYear(-1)).toBe(1999);
		expect(windowYear(100)).toBe(100);
		expect(num(dateSerial(vInt(99), vInt(13), vInt(1)))).toBe(partsToSerial(100, 1, 1));
	});
});

describe('parseDate', () => {
	it('reads periods as time separators and refuses weekday names', () => {
		expect(parseDate('2.5')).toBeCloseTo((2 * 60 + 5) / 1440, 12);
		expect(parseDate('1.2.2020')).toBeUndefined();
		expect(parseDate('Monday, January 6, 2020')).toBeUndefined();
	});

	it('takes a day that the month does not have as the year', () => {
		// Recorded in Excel in 2027.
		const read = (text: string): string | undefined => {
			const serial = parseDate(text, EN_US, 2027);
			return serial === undefined ? undefined : formatDatePattern(serial, 'yyyy-mm-dd hh:nn');
		};
		const expected: Record<string, string | undefined> = {
			'Feb 28': '2027-02-28 00:00',
			'Feb 29': '2029-02-01 00:00',
			'Feb 30': '2030-02-01 00:00',
			'31 Apr': '2031-04-01 00:00',
			'0 Jan': '2000-01-01 00:00',
			'Jan 32': '2032-01-01 00:00',
			'2/29': '2029-02-01 00:00',
			'31/4': '2031-04-01 00:00',
			'31/12': '2027-12-31 00:00',
			'0/5': '2000-05-01 00:00',
			'12/00': '2000-12-01 00:00',
			'10:00 Feb 30': '2030-02-01 10:00',
			'2/99': '1999-02-01 00:00',
			'13/25': undefined,
			'2/30/24': undefined,
			'Feb 30, 2024': undefined,
		};
		for (const [text, date] of Object.entries(expected))
			expect([text, read(text)]).toEqual([text, date]);
	});
	it('takes the current year from the caller', () => {
		expect(parseDate('3/4', DEFAULT_ENV.locale, 2001)).toBe(partsToSerial(2001, 3, 4));
	});
	it('keeps 13:00 PM and makes 12 AM midnight', () => {
		expect(parseDate('13:00 PM')).toBeCloseTo(13 / 24, 12);
		expect(parseDate('12:30 AM')).toBeCloseTo(0.5 / 24, 12);
		expect(parseDate('24:00')).toBeUndefined();
	});
});

describe('TimeSerial', () => {
	it('keeps the sign of the total', () => {
		expect(num(timeSerial(vInt(-1), vInt(0), vInt(0)))).toBeCloseTo(-1 / 24, 15);
	});
});

describe('DateAdd, DateDiff and DatePart bounds', () => {
	it('raises 5 past the last date and for unknown intervals', () => {
		expect(code(() => dateAdd(vStr('d'), vInt(1), vDate(partsToSerial(9999, 12, 31))))).toBe(5);
		expect(code(() => dateAdd(vStr('x'), vInt(1), vDate(0)))).toBe(5);
		expect(code(() => datePart(vStr('ww'), vDate(0), vInt(8)))).toBe(5);
	});
	it('propagates Null', () => {
		expect(dateDiff(vStr('d'), NULL, vDate(0))).toBe(NULL);
		expect(datePart(vStr('d'), NULL)).toBe(NULL);
		expect(weekday(NULL)).toBe(NULL);
	});
	it.each([
		['s', 1, 0.000001, 0.0000125740740740741],
		['s', 0, 0.000001, 0.000001],
		['h', 1, 0.000001, 0.0416676666666667],
		['n', 1, 0.000001, 0.000695444444444444],
		['s', -1, -1.999999, -1.99998742592593],
		['s', 1, -1.999999, 0.0000105740740741563],
	] as const)('keeps fractional seconds in DateAdd(%s, %s, %s)', (unit, n, start, want) => {
		const value = dateAdd(vStr(unit), vInt(n), vDate(start));
		expect(value.vt).toBe(7);
		expect(num(value)).toBeCloseTo(want, 13);
	});

	it.each([
		['m', 0, partsToSerial(2024, 1, 31), partsToSerial(2024, 1, 31)],
		['m', 1, partsToSerial(2024, 1, 31), partsToSerial(2024, 2, 29)],
		['q', 1, partsToSerial(2024, 1, 31), partsToSerial(2024, 4, 30)],
		['yyyy', 1, partsToSerial(2024, 1, 31), partsToSerial(2025, 1, 31)],
		['m', 1, partsToSerial(1899, 1, 31), partsToSerial(1899, 2, 28)],
	] as const)(
		'adds calendar intervals without rounding the base date into tomorrow (%s, %s, %s)',
		(unit, n, start, want) => {
			const fraction = 1 - 2 ** -20;
			const withTime = (day: number): number => (day < 0 ? day - fraction : day + fraction);
			expect(dateAdd(vStr(unit), vInt(n), vDate(withTime(start)))).toEqual(vDate(withTime(want)));
		},
	);

	it('truncates DateAdd counts before enforcing the signed Long range', () => {
		const date = vDate(partsToSerial(2024, 1, 1));
		expect(num(dateAdd(vStr('s'), vDbl(2_147_483_647.9), date))).toBeCloseTo(70_147.1348032407, 9);
		expect(num(dateAdd(vStr('s'), vDbl(-2_147_483_648.9), date))).toBeCloseTo(20_436.8651851852, 9);
		for (const n of [2_147_483_648, -2_147_483_649]) {
			for (const unit of ['s', 'd', 'm']) {
				expect(code(() => dateAdd(vStr(unit), vDbl(n), date))).toBe(6);
			}
		}
	});

	it('coerces DateAdd arguments before validating the interval name', () => {
		expect(dateAdd(vStr('invalid'), vInt(1), NULL)).toBe(NULL);
		expect(code(() => dateAdd(vStr('invalid'), vInt(1), vStr('invalid')))).toBe(13);
		expect(code(() => dateAdd(vStr('invalid'), vDbl(2_147_483_648), NULL))).toBe(6);
		expect(code(() => dateAdd(NULL, vInt(1), NULL))).toBe(94);
	});

	it('returns a Double past the Long range', () => {
		const r = dateDiff(
			vStr('s'),
			vDate(partsToSerial(100, 1, 1)),
			vDate(partsToSerial(9999, 12, 31)),
		);
		expect(r.vt).toBe(5);
		expect(num(r)).toBe(312_413_673_600);
	});
	it('counts the hours of a negative serial in (-1, 0) one short, as Office does', () => {
		expect(num(dateDiff(vStr('h'), vDbl(-0.5), vDbl(0.5)))).toBe(1);
		expect(num(dateDiff(vStr('d'), vDbl(-0.5), vDbl(0.5)))).toBe(0);
	});
});

describe('DatePart Excel argument handling', () => {
	const sunday = vDate(partsToSerial(2024, 1, 7));

	it.each([
		['yyyy', 2024],
		['q', 1],
		['m', 1],
		['y', 7],
		['d', 7],
		['h', 0],
		['n', 0],
		['s', 0],
	] as const)('ignores out-of-range calendar selections for %s', (interval, expected) => {
		expect(datePart(vStr(interval), sunday, vDbl(2_147_483_647), vDbl(-2_147_483_648))).toEqual(
			vInt(expected),
		);
	});

	it('only uses the week-of-year selection for ww', () => {
		expect(datePart(vStr('w'), sunday, vInt(1), vInt(9))).toEqual(vInt(1));
		expect(datePart(vStr('w'), sunday, vDbl(3.5), vInt(9))).toEqual(vInt(5));
		expect(code(() => datePart(vStr('w'), sunday, vDbl(7.5), vInt(1)))).toBe(5);
		expect(code(() => datePart(vStr('ww'), sunday, vInt(1), vDbl(3.5)))).toBe(5);
	});

	it('coerces both calendar arguments as Long, last first, even when unused', () => {
		expect(code(() => datePart(vStr('m'), sunday, vStr('bad'), NULL))).toBe(94);
		expect(code(() => datePart(vStr('m'), sunday, NULL, vStr('bad')))).toBe(13);
		expect(code(() => datePart(NULL, sunday, vStr('bad'), vInt(1)))).toBe(13);
		expect(code(() => datePart(vStr('m'), sunday, vStr('0E10'), vInt(1)))).toBe(6);
		expect(code(() => datePart(vStr('m'), sunday, vInt(1), vDbl(2_147_483_648)))).toBe(6);
	});

	it('handles Null and invalid base dates before validating calendar ranges', () => {
		expect(datePart(vStr('bad'), NULL, vInt(8), vInt(9))).toBe(NULL);
		expect(datePart(vStr('ww'), NULL, vInt(8), vInt(9))).toBe(NULL);
		expect(code(() => datePart(vStr('m'), NULL, NULL, vInt(9)))).toBe(94);
		expect(code(() => datePart(vStr('bad'), vStr('bad'), vInt(8), vInt(9)))).toBe(5);
		expect(code(() => datePart(vStr('w'), vStr('bad'), vInt(8), vInt(9)))).toBe(13);
	});
});

describe('weekOfYear', () => {
	it('puts the days before next year week 1 into week 1 under the four-day rule', () => {
		expect(weekOfYear(partsToSerial(2024, 12, 30), 2, 2)).toBe(1);
		expect(weekOfYear(partsToSerial(2024, 12, 30), 2, 1)).toBe(53);
		expect(weekOfYear(partsToSerial(2024, 12, 30), 2, 3)).toBe(53);
	});
	it("keeps Format's Monday quirk out of DatePart", () => {
		expect(weekOfYear(partsToSerial(2019, 12, 30), 2, 2)).toBe(1);
		expect(weekOfYear(partsToSerial(2019, 12, 30), 2, 2, true)).toBe(53);
	});
});

describe('review regressions: injected clock and time zone', () => {
	it('a date without a year takes the year of the session clock', () => {
		const old = createSession({ clock: () => new Date(Date.UTC(1999, 5, 1)) });
		expect(num(cDate(vStr('3/4'), old))).toBe(partsToSerial(1999, 3, 4));
		expect(isDate(vStr('3/4'), old)).toEqual(vBool(true));
	});

	it('CDate of a number outside the range raises 13 from a Variant, 6 when typed', () => {
		expect(code(() => cDate(vDbl(3_000_000)))).toBe(13);
		expect(code(() => cDate(vDbl(3_000_000), DEFAULT_ENV, true))).toBe(6);
	});

	it('lists every C* function that takes the typed flag, and only those', () => {
		for (const name of TYPED_CONVERSIONS) {
			const fn = (conversion as Record<string, unknown>)[name];
			expect(typeof fn, name).toBe('function');
			expect((fn as (...a: unknown[]) => unknown).length, name).toBe(1);
		}
		expect(TYPED_CONVERSIONS.has('cVar')).toBe(false);
	});

	it('Now uses the injected UTC offset, not the machine time zone', () => {
		const instant = new Date(Date.UTC(2024, 0, 1, 23, 30));
		const tokyo = createSession({ clock: () => instant, utcOffset: fixedUtcOffset(9 * 60) });
		expect(num(now(tokyo))).toBeCloseTo(partsToSerial(2024, 1, 2, 8, 30, 0), 9);
		expect(jsDateToSerial(instant, 0)).toBeCloseTo(partsToSerial(2024, 1, 1, 23, 30, 0), 9);
	});
});

describe('DateAdd mixed argument errors', () => {
	it('reports a malformed count ahead of a Null interval, as Excel does', () => {
		const base = vDate(partsToSerial(2024, 1, 2));
		expect(code(() => dateAdd(NULL, vStr('abc'), base))).toBe(13);
		expect(code(() => dateAdd(NULL, vInt(1), base))).toBe(94);
		expect(code(() => dateAdd(NULL, vDbl(2_147_483_648), base))).toBe(94);
	});
});
