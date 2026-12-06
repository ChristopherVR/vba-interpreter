import { describe, expect, it } from 'vitest';
import { officeTable } from '../__fixtures__/helpers';
import { resolveLexicalOptions } from '../options';
import type { DateParts } from '../tokens';
import { dateSerial } from './calendar';
import { DateLiteralReader } from './date-literal';

interface DateCase {
	readonly literal: string;
	readonly date?: string;
	readonly serial?: number;
	readonly error?: string;
}
const office = officeTable<{ currentYear: number; cases: DateCase[] }>('office-dates');

const reader = new DateLiteralReader(
	resolveLexicalOptions({ currentYear: office.currentYear }).dates,
);
const pad = (value: number, width = 2) => String(value).padStart(width, '0');
const formatted = (parts: DateParts) =>
	`${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;

describe('date literals ([MS-VBAL] 3.3.3)', () => {
	it('reads every form as the VBA editor does (office-dates.json)', () => {
		for (const item of office.cases) {
			const parts = reader.read(item.literal);
			if (item.error) expect(parts, item.literal).toBeNull();
			else {
				expect(parts && formatted(parts), item.literal).toBe(item.date);
				if (item.serial !== undefined && parts)
					expect(dateSerial(parts), item.literal).toBeCloseTo(item.serial, 9);
			}
		}
	});
	it('takes the two-digit year window and the current year as options, never from a clock', () => {
		const at = (literal: string, twoDigitYearMax: number, currentYear = 2000) =>
			new DateLiteralReader(resolveLexicalOptions({ currentYear, twoDigitYearMax }).dates).read(
				literal,
			)?.year;
		expect(at('1/2/29', 2029)).toBe(2029);
		expect(at('1/2/30', 2029)).toBe(1930);
		expect(at('1/2/49', 2049)).toBe(2049);
		expect(at('1/2', 2049, 1999)).toBe(1999);
		expect(resolveLexicalOptions({ twoDigitYearMax: 50 }).dates.twoDigitYearMax).toBe(2049);
	});
	it('tries the configured field orders in turn', () => {
		const dmyFirst = new DateLiteralReader(
			resolveLexicalOptions({ currentYear: 2026, dateOrder: ['dmy', 'mdy'] }).dates,
		);
		expect(dmyFirst.read('1/2/2003')).toMatchObject({ year: 2003, month: 2, day: 1 });
		expect(reader.read('13/1/02')).toMatchObject({ year: 2013, month: 1, day: 2 });
		const noYmd = new DateLiteralReader(
			resolveLexicalOptions({ currentYear: 2026, dateOrder: ['mdy', 'dmy'] }).dates,
		);
		expect(noYmd.read('13/1/02')).toMatchObject({ year: 2002, month: 1, day: 13 });
	});
	it('refuses what is not a date', () => {
		for (const text of ['', '1', '1/2/3/4', 'hello', '1, ', '"a', 'x'.repeat(100)])
			expect(reader.read(text), text).toBeNull();
	});
	it('counts the time back before 1899-12-30', () => {
		const parts = reader.read('12/29/1899 6:00');
		expect(parts && dateSerial(parts)).toBe(-1.25);
	});
});
