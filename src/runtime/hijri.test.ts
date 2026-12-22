import { describe, expect, it } from 'vitest';
import { daysFromHijri, hijriFromDays, hijriMonthDays } from './hijri';

describe('the tabular Hijri calendar', () => {
	it('agrees with the platform calendar of the same rules', () => {
		// ICU's "islamic-tbla" is the tabular calendar counted from 15 July 622 (Julian).
		const format = new Intl.DateTimeFormat('en-u-ca-islamic-tbla-nu-latn', {
			timeZone: 'UTC',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
		});
		for (let days = -490_000; days < 60_000; days += 97) {
			const parts = format.formatToParts(days * 86_400_000);
			const read = (type: string): number =>
				Number(parts.find((part) => part.type === type)?.value);
			expect(hijriFromDays(days)).toEqual({
				year: read('year'),
				month: read('month'),
				day: read('day'),
			});
		}
	});

	it('round trips every day of two 30-year cycles', () => {
		const start = daysFromHijri(1, 1, 1);
		for (let days = start; days < start + 2 * 10_631; days++) {
			const d = hijriFromDays(days);
			expect(d.day).toBeLessThanOrEqual(hijriMonthDays(d.year, d.month));
			expect(daysFromHijri(d.year, d.month, d.day)).toBe(days);
		}
	});

	it('has no date before its first', () => {
		expect(() => hijriFromDays(daysFromHijri(1, 1, 1) - 1)).toThrow();
	});
});
