import { describe, expect, it } from 'vitest';
import { dateSerial, parseDateText } from './date-literal';

const ymd = (text: string) => {
	const parts = parseDateText(text, 2026);
	return parts && [parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second];
};

describe('date literals ([MS-VBAL] 3.3.3)', () => {
	it('reads month/day/year, falling back to day/month/year', () => {
		expect(ymd('1/2/2003')).toEqual([2003, 1, 2, 0, 0, 0]);
		expect(ymd('13/2/2003')).toEqual([2003, 2, 13, 0, 0, 0]);
		expect(ymd('2003-01-02')).toEqual([2003, 1, 2, 0, 0, 0]);
		expect(ymd('2003/12/31')).toEqual([2003, 12, 31, 0, 0, 0]);
	});
	it('reads month names, abbreviated or full', () => {
		expect(ymd('January 2, 2003')).toEqual([2003, 1, 2, 0, 0, 0]);
		expect(ymd('2-Jan-2003')).toEqual([2003, 1, 2, 0, 0, 0]);
		expect(ymd('Sept 9 1999')).toEqual([1999, 9, 9, 0, 0, 0]);
		expect(ymd('Dec 2003')).toEqual([2003, 12, 1, 0, 0, 0]);
	});
	it('fills the year or day when omitted', () => {
		expect(ymd('3/4')).toEqual([2026, 3, 4, 0, 0, 0]);
		expect(ymd('3/2003')).toEqual([2003, 3, 1, 0, 0, 0]);
	});
	it('maps two-digit years to 1930-2029', () => {
		expect(ymd('1/1/29')?.[0]).toBe(2029);
		expect(ymd('1/1/30')?.[0]).toBe(1930);
	});
	it('reads times with and without AM/PM, alone or after a date', () => {
		expect(ymd('10:30')).toEqual([1899, 12, 30, 10, 30, 0]);
		expect(ymd('10:30:15 PM')).toEqual([1899, 12, 30, 22, 30, 15]);
		expect(ymd('12 AM')).toEqual([1899, 12, 30, 0, 0, 0]);
		expect(ymd('3p')).toEqual([1899, 12, 30, 15, 0, 0]);
		expect(ymd('1/2/2003 10:30 PM')).toEqual([2003, 1, 2, 22, 30, 0]);
		expect(ymd('10.30.05')).toEqual([1899, 12, 30, 10, 30, 5]);
	});
	it('refuses what is not a date', () => {
		for (const text of [
			'',
			'1',
			'2/30/2003',
			'13/13/2003',
			'25:00',
			'1/2/3/4',
			'hello',
			'1, ',
			'"a',
			'1/2/2003 13:00 PM',
		])
			expect(parseDateText(text, 2026), text).toBeNull();
	});
	it('converts to the OLE Automation serial, counting time back before 1899-12-30', () => {
		const at = (text: string) => {
			const parts = parseDateText(text, 2026);
			return parts && dateSerial(parts);
		};
		expect(at('12/30/1899')).toBe(0);
		expect(at('1/1/1900')).toBe(2);
		expect(at('1/2/2003')).toBe(37623);
		expect(at('1/2/2003 6:00 PM')).toBe(37623.75);
		expect(at('12/29/1899 6:00')).toBe(-1.25);
	});
});
