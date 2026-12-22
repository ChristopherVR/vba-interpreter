// Weekday and week-of-year rules shared by Weekday, DatePart, DateDiff and Format
// ([MS-VBAL] 6.1.1.7 VbDayOfWeek, 6.1.1.9 VbFirstWeekOfYear).
import type { VbaLocale } from './locale';
import { dateParts, serialDay } from './date-serial';

/** Default for vbUseSystemDayOfWeek when the host supplies no first day. */
export const SYSTEM_FIRST_DAY = 1;
/** Default for vbUseSystem when the host supplies no first-week rule. */
export const SYSTEM_FIRST_WEEK = 1;

/** 1..7 relative to `firstDay` (1 = Sunday ... 7 = Saturday; 0 = system). */
export function weekdayOf(serial: number, firstDay = 1, locale?: VbaLocale): number {
	const first = firstDay === 0 ? (locale?.firstDay ?? SYSTEM_FIRST_DAY) : firstDay;
	const dow = dateParts(serial).weekday;
	return ((dow - first + 7) % 7) + 1;
}

/** The serial day on which week 1 of `year` starts. */
function weekOneStart(
	year: number,
	firstDay: number,
	firstWeek: number,
	locale: VbaLocale | undefined,
): number {
	const jan1 = serialDay(year, 1, 1, locale);
	const offset = weekdayOf(jan1, firstDay) - 1;
	if (firstWeek === 2) return offset <= 3 ? jan1 - offset : jan1 + (7 - offset);
	if (firstWeek === 3) return offset === 0 ? jan1 : jan1 + (7 - offset);
	return jan1 - offset;
}

const isLeap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/**
 * The week of the year (1..53). `firstWeek`: 1 the week of January 1, 2 the first week with four
 * days in the year, 3 the first full week (0 = system). Days before week 1 belong to the last
 * week of the previous year; with rule 2, days on or after the start of next year's week 1 are
 * week 1 (rules 1 and 3 keep them in week 52 or 53, as VBA does).
 *
 * `formatQuirk` reproduces what `Format`'s "ww" does and `DatePart` does not (observed in Office;
 * Microsoft's KB Q200299): with Monday weeks and rule 2, a Monday that starts next year's week 1
 * stays week 53 when the next year is a leap year.
 */
export function weekOfYear(
	serial: number,
	firstDay = 1,
	firstWeek = 1,
	formatQuirk = false,
	locale?: VbaLocale,
): number {
	const fw = firstWeek === 0 ? (locale?.firstWeek ?? SYSTEM_FIRST_WEEK) : firstWeek;
	const fd = firstDay === 0 ? (locale?.firstDay ?? SYSTEM_FIRST_DAY) : firstDay;
	const day = Math.floor(serial < 0 ? Math.ceil(serial) : serial);
	const { year, weekday } = dateParts(day, locale);
	let start = weekOneStart(year, fd, fw, locale);
	if (day < start) start = weekOneStart(year - 1, fd, fw, locale);
	else if (fw === 2 && day >= weekOneStart(year + 1, fd, fw, locale)) {
		const quirk =
			formatQuirk && locale?.calendar !== 'hijri' && fd === 2 && weekday === 2 && isLeap(year + 1);
		if (!quirk) return 1;
	}
	return Math.floor((day - start) / 7) + 1;
}
