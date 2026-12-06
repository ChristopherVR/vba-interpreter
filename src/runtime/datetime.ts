// VBA.DateTime ([MS-VBAL] 6.1.2.4): the clock, DateSerial/TimeSerial/DateValue/TimeValue, the
// part readers (Year ... Second, Weekday) and the names (WeekdayName, MonthName).
import { scalar, toDate, toInt, toBool } from './coerce';
import { dateParts, DATE_MAX, DATE_MIN, partsToSerial, splitSerial } from './date-serial';
import { parseDate, windowYear } from './date-text';
import { VbaRuntimeError } from './errors';
import { DEFAULT_ENV, given, type VbaEnv, type VbaSession } from './session';
import { jsDateToSerial, NULL, vDate, vInt, vSng, vStr, type Value } from './value';
import { weekdayOf } from './week';

/**
 * A date argument as a serial, or undefined for Null (the caller returns Null). A number outside
 * the Date range is a type mismatch here (Year(3000000) raises 13, not CDate's overflow 6).
 */
export function dateArg(v: Value, env: VbaEnv = DEFAULT_ENV): number | undefined {
	v = scalar(v);
	if (v.vt === 1) return undefined;
	try {
		return toDate(v, env.locale);
	} catch (e) {
		if (e instanceof VbaRuntimeError && e.number === 6) throw new VbaRuntimeError(13);
		throw e;
	}
}

const part =
	(read: (p: ReturnType<typeof dateParts>) => number) =>
	(v: Value, env: VbaEnv = DEFAULT_ENV): Value => {
		const d = dateArg(v, env);
		return d === undefined ? NULL : vInt(read(dateParts(d)));
	};

export const year = part((p) => p.year);
export const month = part((p) => p.month);
export const day = part((p) => p.day);
export const hour = part((p) => p.hour);
export const minute = part((p) => p.minute);
export const second = part((p) => p.second);

/** A day-of-week argument: 0 (system) .. 7, else error 5. Omitted gives `fallback`. */
export function dayOfWeekArg(
	v: Value | undefined,
	fallback: number,
	env: VbaEnv = DEFAULT_ENV,
): number {
	if (!given(v)) return fallback;
	const n = toInt(v, env.locale);
	if (n < 0 || n > 7) throw new VbaRuntimeError(5);
	return n;
}

/** `Weekday(date, [firstdayofweek = vbSunday])`. */
export function weekday(v: Value, firstDay?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const d = dateArg(v, env);
	if (d === undefined) return NULL;
	return vInt(weekdayOf(d, dayOfWeekArg(firstDay, 1, env)));
}

/**
 * `DateSerial(year, month, day)`: parts may overflow into the next unit. Months carry into the
 * year first, and the two-digit window applies to the year that results (so DateSerial(99, 13, 1)
 * is in year 100, and a negative year counts back from 2000).
 */
export function dateSerial(y: Value, m: Value, d: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const yy = toInt(y, env.locale);
	const mm = toInt(m, env.locale);
	const dd = toInt(d, env.locale);
	const carried = yy + Math.floor((mm - 1) / 12);
	const month = ((((mm - 1) % 12) + 12) % 12) + 1;
	const serial = partsToSerial(windowYear(carried), month, dd);
	if (serial < DATE_MIN || serial > DATE_MAX) throw new VbaRuntimeError(5);
	return vDate(serial);
}

/**
 * `TimeSerial(hour, minute, second)`: the signed number of seconds as a fraction of a day, so
 * TimeSerial(-1, 0, 0) is the serial -1/24 (shown as 1:00:00 AM, as a negative serial's time
 * counts forward).
 */
export function timeSerial(h: Value, n: Value, s: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const hh = toInt(h, env.locale);
	const nn = toInt(n, env.locale);
	const ss = toInt(s, env.locale);
	const serial = (hh * 3600 + nn * 60 + ss) / 86_400;
	if (serial < DATE_MIN || serial > DATE_MAX) throw new VbaRuntimeError(5);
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
	const d = parseDate(v.v, env.locale);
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
	const n = toInt(weekdayNo, env.locale);
	if (n < 1 || n > 7) throw new VbaRuntimeError(5);
	const first = dayOfWeekArg(firstDay, 0, env) || 1;
	const index = (n - 1 + first - 1) % 7;
	const short = given(abbreviate) && toBool(abbreviate, env.locale);
	return vStr((short ? env.locale.dayAbbr : env.locale.dayNames)[index] ?? '');
}

/** `MonthName(month, [abbreviate])`. */
export function monthName(monthNo: Value, abbreviate?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const n = toInt(monthNo, env.locale);
	if (n < 1 || n > 12) throw new VbaRuntimeError(5);
	const short = given(abbreviate) && toBool(abbreviate, env.locale);
	return vStr((short ? env.locale.monthAbbr : env.locale.monthNames)[n - 1] ?? '');
}

// ---- The clock (session state) ----

/** `Now`: the session clock's local date and time, to the second. */
export function now(s: VbaSession): Value {
	const c = s.clock();
	return vDate(jsDateToSerial(c));
}

/** `Date`: today. */
export const date = (s: VbaSession): Value => vDate(splitSerial(jsDateToSerial(s.clock())).day);

/** `Time`: the time of day. */
export const time = (s: VbaSession): Value =>
	vDate(splitSerial(jsDateToSerial(s.clock())).seconds / 86_400);

/** `Timer`: seconds since midnight as a Single, with hundredths. */
export function timer(s: VbaSession): Value {
	const c = s.clock();
	const ms =
		((c.getHours() * 60 + c.getMinutes()) * 60 + c.getSeconds()) * 1000 + c.getMilliseconds();
	return vSng(Math.floor(ms / 10) / 100);
}

const pad2 = (n: number): string => n.toString().padStart(2, '0');

/** `Date$`: "mm-dd-yyyy". */
export function dateS(s: VbaSession): Value {
	const c = s.clock();
	return vStr(
		`${pad2(c.getMonth() + 1)}-${pad2(c.getDate())}-${c.getFullYear().toString().padStart(4, '0')}`,
	);
}

/** `Time$`: "hh:mm:ss" (24-hour). */
export function timeS(s: VbaSession): Value {
	const c = s.clock();
	return vStr(`${pad2(c.getHours())}:${pad2(c.getMinutes())}:${pad2(c.getSeconds())}`);
}
