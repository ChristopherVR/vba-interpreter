import { describe, expect, it } from 'vitest';
import { dateDiff, datePart } from './datetime-calc';
import { serialDay } from './date-serial';
import { vDate, vInt, vLng, vStr } from './value';

// Excel 16.0 observations for CDate values immediately before midnight.
describe('calendar intervals round OLE date serials at midnight', () => {
	it.each(['d', 'y', 'w', 'ww'])('counts rounded day boundaries for %s', (unit) => {
		expect(dateDiff(vStr(unit), vDate(0.999999999), vDate(1.000000001))).toEqual(vLng(0));
		expect(dateDiff(vStr(unit), vDate(0), vDate(6.999999999))).toEqual(
			vLng(unit.startsWith('w') ? 1 : 7),
		);
		expect(dateDiff(vStr(unit), vDate(-1.999999999), vDate(0))).toEqual(
			vLng(unit.startsWith('w') ? 0 : 2),
		);
	});

	it('uses calendar days for week boundaries before the OLE epoch', () => {
		const negative = vDate(-6.999999999);
		expect(dateDiff(vStr('ww'), vDate(0), negative, vInt(2))).toEqual(vLng(0));
		expect(dateDiff(vStr('ww'), negative, vDate(0), vInt(2))).toEqual(vLng(0));
	});

	it('uses the same rounded date for the year and day of year', () => {
		expect(datePart(vStr('y'), vDate(0.999999999))).toEqual(vInt(365));
		expect(datePart(vStr('y'), vDate(serialDay(2024, 3, 1) + 0.999999999))).toEqual(vInt(62));
		expect(datePart(vStr('y'), vDate(serialDay(2024, 12, 31) + 0.999999999))).toEqual(vInt(1));
	});
});
