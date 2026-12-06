import type { DateParts } from '../tokens';

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeap(year: number): boolean {
	return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysIn(year: number, month: number): number {
	return month === 2 && isLeap(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
}

/** Whether a calendar date is in VBA's Date range (100-01-01 to 9999-12-31) and exists. */
export function isValidDate(year: number, month: number, day: number): boolean {
	return (
		Number.isInteger(year) &&
		year >= 100 &&
		year <= 9999 &&
		month >= 1 &&
		month <= 12 &&
		day >= 1 &&
		day <= daysIn(year, month)
	);
}

/**
 * The year a date literal's year part means. One or two digits fall in the hundred years ending
 * at `twoDigitYearMax` (1950-2049 by default, as the VBA editor reads `#1/2/49#` and `#1/2/50#`);
 * three or more digits are taken as written.
 */
export function windowYear(value: number, digits: number, twoDigitYearMax: number): number {
	if (digits > 2) return value;
	const first = twoDigitYearMax - 99;
	return first + ((((value - first) % 100) + 100) % 100);
}

/** Days from 1970-01-01 to a proleptic Gregorian date (any year). */
function daysFromCivil(year: number, month: number, day: number): number {
	const y = month <= 2 ? year - 1 : year;
	const era = Math.floor(y / 400);
	const yoe = y - era * 400;
	const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
	const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
	return era * 146_097 + doe - 719_468;
}

const OLE_EPOCH = daysFromCivil(1899, 12, 30);

/** The OLE Automation serial of a date and time. Dates before 1899-12-30 count the time back. */
export function dateSerial(parts: Omit<DateParts, 'hasDate' | 'hasTime'>): number {
	const days = daysFromCivil(parts.year, parts.month, parts.day) - OLE_EPOCH;
	const fraction = (parts.hour * 3600 + parts.minute * 60 + parts.second) / 86_400;
	return days >= 0 ? days + fraction : days - fraction;
}
