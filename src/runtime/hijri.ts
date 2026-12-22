// The tabular Hijri calendar `Calendar = vbCalHijri` selects: 30-year cycles of 10,631 days whose
// leap years are 2, 5, 7, 10, 13, 16, 18, 21, 24, 26 and 29, counted from 18 July 622 (Gregorian),
// as Microsoft documents for its Hijri calendar. Odd months have 30 days and even months 29; the
// twelfth has 30 in a leap year.
import { VbaRuntimeError } from './errors';
import type { VbaLocale } from './locale';

/** The day before 1 Muharram of year 1, as days from 1970-01-01. */
const EPOCH = -492_150;
const CYCLE_DAYS = 10_631;
/** The last year a two-digit Hijri year means: 0..51 is 1400..1451, 52..99 is 1352..1399. */
export const HIJRI_TWO_DIGIT_YEAR_MAX = 1451;

const leapsBefore = (yearOfCycle: number): number => Math.floor((11 * yearOfCycle + 14) / 30);

/** Whether a Hijri year has 355 days. */
export const isHijriLeap = (year: number): boolean => (((11 * year + 14) % 30) + 30) % 30 < 11;

/** Days in a Hijri month (1 to 12). */
export const hijriMonthDays = (year: number, month: number): number =>
	month % 2 === 1 || (month === 12 && isHijriLeap(year)) ? 30 : 29;

/** Days from 1970-01-01 of a Hijri date; the month and the day may overflow. */
export function daysFromHijri(year: number, month: number, day: number): number {
	const y = year + Math.floor((month - 1) / 12) - 1;
	const m = (((month - 1) % 12) + 12) % 12;
	const cycle = Math.floor(y / 30);
	const inCycle = y - cycle * 30;
	return (
		EPOCH +
		cycle * CYCLE_DAYS +
		inCycle * 354 +
		leapsBefore(inCycle) +
		m * 29 +
		Math.ceil(m / 2) +
		day
	);
}

/** The Hijri date of a count of days from 1970-01-01. Error 5 before the calendar begins. */
export function hijriFromDays(days: number): { year: number; month: number; day: number } {
	if (days <= EPOCH) throw new VbaRuntimeError(5);
	const since = days - EPOCH - 1;
	const cycle = Math.floor(since / CYCLE_DAYS);
	let rest = since - cycle * CYCLE_DAYS;
	let inCycle = Math.min(29, Math.floor(rest / 354));
	if (rest < inCycle * 354 + leapsBefore(inCycle)) inCycle--;
	rest -= inCycle * 354 + leapsBefore(inCycle);
	const year = cycle * 30 + inCycle + 1;
	let month = 1;
	while (month < 12 && rest >= hijriMonthDays(year, month)) rest -= hijriMonthDays(year, month++);
	return { year, month, day: rest + 1 };
}

const freeze = (names: string): readonly string[] => Object.freeze(names.split('|'));
const MONTHS = freeze(
	"Muharram|Safar|Rabi' I|Rabi' II|Jumada I|Jumada II|Rajab|Sha'ban|Ramadan|Shawwal|Dhu al-Qi'dah|Dhu al-Hijjah",
);

const derived = new WeakMap<VbaLocale, VbaLocale>();

/** The same regional settings read with the Hijri calendar and its month names. */
export function hijriLocale(locale: VbaLocale): VbaLocale {
	if (locale.calendar === 'hijri') return locale;
	let hijri = derived.get(locale);
	if (!hijri) {
		hijri = Object.freeze({
			...locale,
			calendar: 'hijri' as const,
			monthNames: locale.hijriMonthNames ?? MONTHS,
			monthAbbr: locale.hijriMonthNames ?? MONTHS,
		});
		derived.set(locale, hijri);
	}
	return hijri;
}
