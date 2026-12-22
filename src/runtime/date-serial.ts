// OLE Automation dates ([MS-VBAL] 2.1, 5.5.1.2.3): a Double counting days from 1899-12-30, whose
// fraction is the time of day. Before the epoch the integer part counts back but the fraction
// still counts forward from midnight: -1.25 is 1899-12-29 06:00.
import { VbaRuntimeError } from './errors';
import { daysFromHijri, hijriFromDays } from './hijri';
import type { VbaLocale } from './locale';

/** The serial at midnight on 0100-01-01, the earliest VBA calendar day. */
export const DATE_MIN = -657_434;
/** The serial of 9999-12-31 23:59:59, the latest VBA Date. */
export const DATE_MAX = 2_958_465.999_988_426;

/** The calendar fields of a date serial, as {@link dateParts} returns them. */
export interface DateParts {
	/** The year, 100 to 9999 for a valid Date. */
	year: number;
	/** The month, 1 to 12. */
	month: number;
	/** The day of the month, 1 to 31. */
	day: number;
	/** The hour, 0 to 23. */
	hour: number;
	/** The minute, 0 to 59. */
	minute: number;
	/** The second, 0 to 59. */
	second: number;
	/** 1 = Sunday ... 7 = Saturday. */
	weekday: number;
}

/** Days from 1970-01-01 of a proleptic Gregorian date (month may be any integer). */
export function daysFromCivil(y: number, m: number, d: number): number {
	y += Math.floor((m - 1) / 12);
	m = ((((m - 1) % 12) + 12) % 12) + 1;
	y -= m <= 2 ? 1 : 0;
	const era = Math.floor(y / 400);
	const yoe = y - era * 400;
	const mp = (m + 9) % 12;
	const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
	const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
	return era * 146_097 + doe - 719_468;
}

/** The civil date (year, month 1 to 12, day 1 to 31) of a count of days from 1970-01-01. */
export function civilFromDays(z: number): { year: number; month: number; day: number } {
	z += 719_468;
	const era = Math.floor(z / 146_097);
	const doe = z - era * 146_097;
	const yoe = Math.floor(
		(doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365,
	);
	const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
	const mp = Math.floor((5 * doy + 2) / 153);
	const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
	const month = mp < 10 ? mp + 3 : mp - 9;
	return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

/** 1899-12-30 as days from 1970-01-01. */
const EPOCH = -25_569;

/** The serial day number (no time) of a date; months and days may overflow, as DateSerial allows. */
export const serialDay = (year: number, month: number, day: number, loc?: VbaLocale): number =>
	(loc?.calendar === 'hijri' ? daysFromHijri : daysFromCivil)(year, month, 1) + day - 1 - EPOCH;

/** Combines a day number and a time fraction (0 <= t < 1) into a serial. */
export const combine = (day: number, time: number): number =>
	day < 0 && time > 0 ? day - time : day + time;

/** A valid Date serial, including the negative fractional times on the earliest day. */
export const isDateSerial = (serial: number): boolean =>
	serial > DATE_MIN - 1 && serial < 2_958_466;

/** A result within the VBA Date range through its last whole second. */
export const isDateResult = (serial: number): boolean => isDateSerial(serial) && serial <= DATE_MAX;

/** Raises error 6 when a serial is outside the Date range. */
export function checkDate(serial: number): number {
	if (!isDateSerial(serial)) throw new VbaRuntimeError(6);
	return serial;
}

/**
 * Splits the serial as OLE Automation does: bias the absolute serial by half a second before
 * extracting the day and time. The order matters: the Double's precision varies by serial day,
 * so nominal half-seconds do not all round identically.
 */
export function splitSerial(serial: number): { day: number; seconds: number } {
	const day = Math.trunc(serial) || 0;
	const magnitude = Math.abs(serial);
	const biased = magnitude + 0.5 / 86_400;
	// At the final date, OLE Automation omits the bias (it also refuses to round into it).
	const rounded = biased >= Math.trunc(DATE_MAX) ? magnitude : biased;
	const roundedDay = Math.floor(rounded);
	const seconds = Math.floor((rounded - roundedDay) * 86_400);
	// A midnight rollover moves forward on the calendar, even before the epoch.
	return { day: day + (roundedDay - Math.abs(day)), seconds };
}

/**
 * The calendar fields and weekday of a date serial, with the time rounded to the second as
 * {@link splitSerial} does. The calendar is Gregorian unless the locale selects another.
 */
export function dateParts(serial: number, loc?: VbaLocale): DateParts {
	const { day, seconds } = splitSerial(serial);
	const civil = (loc?.calendar === 'hijri' ? hijriFromDays : civilFromDays)(day + EPOCH);
	return {
		...civil,
		hour: Math.floor(seconds / 3600),
		minute: Math.floor((seconds % 3600) / 60),
		second: seconds % 60,
		weekday: ((((day + 6) % 7) + 7) % 7) + 1,
	};
}

/** A serial from date and time parts (all may overflow their ranges, as DateSerial/TimeSerial). */
export function partsToSerial(
	year: number,
	month: number,
	day: number,
	hour = 0,
	minute = 0,
	second = 0,
): number {
	const d = serialDay(year, month, day);
	const t = (hour * 3600 + minute * 60 + second) / 86_400;
	const whole = Math.floor(t);
	return combine(d + whole, t - whole);
}
