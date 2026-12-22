// VBA.DateTime ([MS-VBAL] 6.1.2.4): the clock, DateSerial/TimeSerial/DateValue/TimeValue, the
// part readers (Year ... Second, Weekday) and the names (WeekdayName, MonthName).
import { scalar, toDate, toInt, toLng, toBool } from './coerce';
import {
	checkDate,
	dateParts,
	isDateResult,
	partsToSerial,
	serialDay,
	splitSerial,
} from './date-serial';
import { parseDate, twoDigitYearMax, windowYear } from './date-text';
import { VbaRuntimeError } from './errors';
import { currentYear, DEFAULT_ENV, localNow, type LocalTime, type VbaEnv } from './env';
import { NULL, vDate, vInt, vSng, vStr, type Value, given } from './value';
import { SYSTEM_FIRST_DAY, weekdayOf } from './week';

/**
 * A date argument as a serial, or undefined for Null (the caller returns Null). A number outside
 * the Date range is a type mismatch here (Year(3000000) raises 13, not CDate's overflow 6).
 */
export function dateArg(v: Value, env: VbaEnv = DEFAULT_ENV): number | undefined {
	v = scalar(v);
	if (v.vt === 1) return undefined;
	try {
		return checkDate(toDate(v, env));
	} catch (e) {
		if (e instanceof VbaRuntimeError && e.number === 6) throw new VbaRuntimeError(13);
		throw e;
	}
}

const part =
	(read: (p: ReturnType<typeof dateParts>) => number) =>
	(v: Value, env: VbaEnv = DEFAULT_ENV): Value => {
		const d = dateArg(v, env);
		return d === undefined ? NULL : vInt(read(dateParts(d, env.locale)));
	};

/** VBA's `Year` function: the year of a date as an Integer; Null for Null. */
export const year = part((p) => p.year);
/** VBA's `Month` function: the month (1 to 12) as an Integer; Null for Null. */
export const month = part((p) => p.month);
/** VBA's `Day` function: the day of the month (1 to 31) as an Integer; Null for Null. */
export const day = part((p) => p.day);
/** VBA's `Hour` function: the hour (0 to 23) as an Integer; Null for Null. */
export const hour = part((p) => p.hour);
/** VBA's `Minute` function: the minute (0 to 59) as an Integer; Null for Null. */
export const minute = part((p) => p.minute);
/** VBA's `Second` function: the second (0 to 59) as an Integer; Null for Null. */
export const second = part((p) => p.second);

/** A day-of-week argument: 0 (system) .. 7, else error 5. Omitted gives `fallback`. */
export function dayOfWeekArg(
	v: Value | undefined,
	fallback: number,
	env: VbaEnv = DEFAULT_ENV,
): number {
	return given(v) ? checkedDayOfWeek(toInt(v, env)) : fallback;
}

function checkedDayOfWeek(n: number): number {
	if (n < 0 || n > 7) throw new VbaRuntimeError(5);
	return n;
}

/** `Weekday(date, [firstdayofweek = vbSunday])`. */
export function weekday(v: Value, firstDay?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	// Native VBA coerces the optional Long first, but a Null date skips its enum range check.
	const first = given(firstDay) ? toLng(firstDay, env) : 1;
	const d = dateArg(v, env);
	return d === undefined ? NULL : vInt(weekdayOf(d, checkedDayOfWeek(first), env.locale));
}

/**
 * `DateSerial(year, month, day)`: parts may overflow into the next unit. Months carry into the
 * year first, and the two-digit window applies to the year that results (so DateSerial(99, 13, 1)
 * is in year 100, and a negative year counts back from 2000).
 */
export function dateSerial(y: Value, m: Value, d: Value, env: VbaEnv = DEFAULT_ENV): Value {
	// VBA coerces these arguments from right to left, which decides the error when several are invalid.
	const dd = toInt(d, env);
	const mm = toInt(m, env);
	const yy = toInt(y, env);
	const carried = yy + Math.floor((mm - 1) / 12);
	const month = ((((mm - 1) % 12) + 12) % 12) + 1;
	const serial = serialDay(windowYear(carried, twoDigitYearMax(env.locale)), month, dd, env.locale);
	if (!isDateResult(serial)) throw new VbaRuntimeError(5);
	return vDate(serial);
}

/**
 * `TimeSerial(hour, minute, second)`: the signed number of seconds as a fraction of a day, so
 * TimeSerial(-1, 0, 0) is the serial -1/24 (shown as 1:00:00 AM, as a negative serial's time
 * counts forward).
 */
export function timeSerial(h: Value, n: Value, s: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const ss = toInt(s, env);
	const nn = toInt(n, env);
	const hh = toInt(h, env);
	const serial = (hh * 3600 + nn * 60 + ss) / 86_400;
	if (!isDateResult(serial)) throw new VbaRuntimeError(5);
	return vDate(serial);
}

/**
 * The argument of DateValue and TimeValue: a Date, or a String that parses as one. Null raises
 * error 94 and any other type (a number included) error 13, as VBA does.
 */
function textOrDate(v: Value, env: VbaEnv): number {
	v = scalar(v);
	if (v.vt === 1) throw new VbaRuntimeError(94);
	if (v.vt === 7) return v.v;
	if (v.vt !== 8) throw new VbaRuntimeError(13);
	const d = parseDate(v.v, env.locale, currentYear(env));
	if (d === undefined) throw new VbaRuntimeError(13);
	return d;
}

/** `DateValue(date)`: the date part of a date string (or date). */
export const dateValue = (v: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	vDate(splitSerial(textOrDate(v, env)).day);

/** `TimeValue(time)`: the time part of a time string (or date). */
export const timeValue = (v: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	vDate(splitSerial(textOrDate(v, env)).seconds / 86_400);

/** `WeekdayName(weekday, [abbreviate], [firstdayofweek = vbUseSystemDayOfWeek])`. */
export function weekdayName(
	weekdayNo: Value,
	abbreviate?: Value,
	firstDay?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// VBA coerces arguments from right to left before checking the supported calendar ranges.
	const first = given(firstDay) ? toLng(firstDay, env) : 0;
	const short = given(abbreviate) && toBool(abbreviate, env);
	const n = toLng(weekdayNo, env);
	if (n < 1 || n > 7 || first < 0 || first > 7) throw new VbaRuntimeError(5);
	const index = (n - 1 + (first || env.locale.firstDay || SYSTEM_FIRST_DAY) - 1) % 7;
	return vStr((short ? env.locale.dayAbbr : env.locale.dayNames)[index] ?? '');
}

/** `MonthName(month, [abbreviate])`. */
export function monthName(monthNo: Value, abbreviate?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const short = given(abbreviate) && toBool(abbreviate, env);
	const n = toLng(monthNo, env);
	if (n < 1 || n > 12) throw new VbaRuntimeError(5);
	return vStr((short ? env.locale.monthAbbr : env.locale.monthNames)[n - 1] ?? '');
}

// ---- The clock (session state) ----

/** A local time as a Date serial, to the second. */
const serialOf = (t: LocalTime): number =>
	partsToSerial(t.year, t.month, t.day) + (t.hour * 3600 + t.minute * 60 + t.second) / 86_400;

/** `Now`: the environment clock's local date and time, to the second. */
export const now = (env: VbaEnv = DEFAULT_ENV): Extract<Value, { vt: 7 }> =>
	vDate(serialOf(localNow(env)));

/** `Date`: today. */
export function date(env: VbaEnv = DEFAULT_ENV): Value {
	const t = localNow(env);
	return vDate(partsToSerial(t.year, t.month, t.day));
}

/** `Time`: the time of day. */
export function time(env: VbaEnv = DEFAULT_ENV): Value {
	const t = localNow(env);
	return vDate((t.hour * 3600 + t.minute * 60 + t.second) / 86_400);
}

/** Seconds since local midnight, to the hundredth: `Timer`, and the seed Randomize mixes in. */
export function timerSeconds(env: VbaEnv = DEFAULT_ENV): number {
	const t = localNow(env);
	const ms = ((t.hour * 60 + t.minute) * 60 + t.second) * 1000 + t.millisecond;
	return Math.fround(Math.floor(ms / 10) / 100);
}

/** `Timer`: seconds since midnight as a Single, with hundredths. */
export const timer = (env: VbaEnv = DEFAULT_ENV): Value => vSng(timerSeconds(env));

const pad2 = (n: number): string => n.toString().padStart(2, '0');

/** `Date$`: "mm-dd-yyyy". */
export function dateS(env: VbaEnv = DEFAULT_ENV): Value {
	const t = dateParts(now(env).v, env.locale);
	return vStr(`${pad2(t.month)}-${pad2(t.day)}-${t.year.toString().padStart(4, '0')}`);
}

/** `Time$`: "hh:mm:ss" (24-hour). */
export function timeS(env: VbaEnv = DEFAULT_ENV): Value {
	const t = localNow(env);
	return vStr(`${pad2(t.hour)}:${pad2(t.minute)}:${pad2(t.second)}`);
}
