// Read-only reference: Windows PowerShell 5.1 (.NET Framework / Windows NLS),
// Windows NT 10.0.26300, no user overrides. Repeat for each profile tag below.
// $c = [Globalization.CultureInfo]::new('de-DE', $false)
// $f = $c.DateTimeFormat
// $d = [datetime]::new(2024,3,4,15,4,5)
// 'd','D','T','MMM','ddd' | ForEach-Object { $d.ToString($_,$c) }
// (-1234.5).ToString('N',$c)
// (-1234.5).ToString('C',$c)
// $f.Calendar.GetWeekOfYear([datetime]::new(2021,1,1), $f.CalendarWeekRule, $f.FirstDayOfWeek)
// These are regional data fixtures, separate from the Excel capture suite.
import { describe, expect, it } from 'vitest';
import {
	DE_DE,
	FR_FR,
	EN_AU,
	EN_GB,
	EN_US,
	makeEnv,
	makeLocale,
	dateValue,
	parseDate,
	partsToSerial,
	weekday,
	weekdayName,
	monthName,
	datePart,
	dateDiff,
	formatValue,
	formatDateTime,
	formatNumber,
	formatCurrency,
	toDbl,
	toStr,
	vStr,
	vDbl,
	vInt,
	vLng,
	vDate,
	TRUE,
	FALSE,
	isDate,
} from './index';

const fixtures = [
	{
		locale: DE_DE,
		short: '04.03.2024',
		long: 'Montag, 4. März 2024',
		time: '15:04:05',
		month: 'Mrz',
		day: 'Mo',
		number: '-1.234,50',
		currency: '-1.234,50 €',
		week: 53,
	},
	{
		locale: FR_FR,
		short: '04/03/2024',
		long: 'lundi 4 mars 2024',
		time: '15:04:05',
		month: 'mars',
		day: 'lun.',
		number: '-1\u202f234,50',
		currency: '-1\u202f234,50 €',
		week: 53,
	},
	{
		locale: EN_GB,
		short: '04/03/2024',
		long: '04 March 2024',
		time: '15:04:05',
		month: 'Mar',
		day: 'Mon',
		number: '-1,234.50',
		currency: '-£1,234.50',
		week: 53,
	},
	{
		locale: EN_AU,
		short: '4/03/2024',
		long: 'Monday, 4 March 2024',
		time: '3:04:05 PM',
		month: 'Mar',
		day: 'Mon',
		number: '-1,234.50',
		currency: '-$1,234.50',
		week: 1,
	},
];

const monday = partsToSerial(2024, 3, 4);
const date = vDate(monday + (15 * 3600 + 4 * 60 + 5) / 86400);
const friday = vDate(partsToSerial(2021, 1, 1));
const zero = vInt(0);
const sunday = vInt(1);

describe.each(fixtures)('$locale.tag against Windows regional data', (f) => {
	const env = makeEnv({ locale: f.locale });
	it('formats the regional short date, long date, time and abbreviated names', () => {
		expect(formatDateTime(date, vInt(2), env)).toEqual(vStr(f.short));
		expect(formatDateTime(date, vInt(1), env)).toEqual(vStr(f.long));
		expect(formatDateTime(date, vInt(3), env)).toEqual(vStr(f.time));
		expect(toStr(date, env)).toBe(f.short + ' ' + f.time);
		expect(monthName(vInt(3), TRUE, env)).toEqual(vStr(f.month));
		expect(weekdayName(vInt(1), TRUE, undefined, env)).toEqual(vStr(f.day));
		expect(formatValue(date, 'ddd mmm', 1, 1, env)).toBe(f.day + ' ' + f.month);
		expect(dateValue(vStr(f.short + ' ' + f.time), env)).toEqual(vDate(monday));
	});

	it('roundtrips regional grouping, decimal and currency through numeric conversion', () => {
		const n = vDbl(-1234.5);
		expect(formatNumber(n, undefined, undefined, undefined, undefined, env)).toEqual(
			vStr(f.number),
		);
		expect(formatCurrency(n, undefined, undefined, undefined, undefined, env)).toEqual(
			vStr(f.currency),
		);
		expect(formatValue(n, 'Currency', 1, 1, env)).toBe(f.currency);
		expect(toDbl(vStr(f.number), env)).toEqual(-1234.5);
		expect(toDbl(vStr(f.currency), env)).toEqual(-1234.5);
	});

	it('uses NLS for system arguments while preserving omitted and explicit VBA defaults', () => {
		expect(weekday(friday, zero, env)).toEqual(vInt(5));
		expect(weekday(friday, undefined, env)).toEqual(vInt(6));
		expect(weekday(friday, sunday, env)).toEqual(vInt(6));
		expect(datePart(vStr('w'), friday, zero, zero, env)).toEqual(vInt(5));
		expect(datePart(vStr('ww'), friday, zero, zero, env)).toEqual(vInt(f.week));
		expect(datePart(vStr('ww'), friday, zero, undefined, env)).toEqual(vInt(1));
		expect(formatValue(friday, 'w-ww', 0, 0, env)).toBe('5-' + f.week);
		expect(formatValue(friday, 'w-ww', 1, 1, env)).toBe('6-1');
		expect(dateDiff(vStr('ww'), vDate(monday - 1), vDate(monday), zero, zero, env)).toEqual(
			vLng(1),
		);
		expect(dateDiff(vStr('ww'), vDate(monday - 1), vDate(monday), sunday, zero, env)).toEqual(
			vLng(0),
		);
	});

	it('reads every regional month in full and abbreviated form', () => {
		for (const names of [f.locale.monthNames, f.locale.monthAbbr]) {
			expect(Object.isFrozen(names)).toBe(true);
			expect(names).toHaveLength(12);
			for (const [i, name] of names.entries())
				expect(parseDate('17 ' + name + ' 2024', f.locale), name).toBe(
					partsToSerial(2024, i + 1, 17),
				);
		}
	});
});

it('recognises accents in composed and decomposed form without accepting arbitrary words', () => {
	const french = makeEnv({ locale: FR_FR });
	expect(parseDate('29 FÉVR. 2024', FR_FR)).toBe(partsToSerial(2024, 2, 29));
	expect(parseDate('29 fe\u0301vrier 2024', FR_FR)).toBe(partsToSerial(2024, 2, 29));
	expect(parseDate('4. MÄRZ 2024', DE_DE)).toBe(monday);
	expect(isDate(vStr('4 août 2024'), french)).toEqual(TRUE);
	expect(isDate(vStr('4 août 2024'))).toEqual(FALSE);
	expect(isDate(vStr('4 inconnu 2024'), french)).toEqual(FALSE);
	expect(parseDate('é'.repeat(65), FR_FR)).toBeUndefined();
});

it('respects a custom Sunday or Saturday without changing en-US', () => {
	const env = makeEnv({ locale: makeLocale({ firstDay: 7, firstWeek: 3 }) });
	expect(weekdayName(sunday, FALSE, zero, env)).toEqual(vStr('Saturday'));
	expect(weekdayName(sunday, FALSE, sunday, env)).toEqual(vStr('Sunday'));
	expect(weekday(friday, zero, env)).toEqual(vInt(7));
	expect(weekday(friday, zero)).toEqual(vInt(6));
	expect(parseDate('04/03/2024', EN_US)).toBe(partsToSerial(2024, 4, 3));
});
