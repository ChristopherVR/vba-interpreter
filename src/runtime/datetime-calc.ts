// DateAdd, DateDiff and DatePart ([MS-VBAL] 6.1.2.4.1.1-3).
import { scalar, toDbl, toLng, toStr } from './coerce';
import { combine, dateParts, isDateResult, serialDay, splitSerial } from './date-serial';
import { dateArg } from './datetime';
import { VbaRuntimeError } from './errors';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { NULL, VT, vDate, vDbl, vInt, vLng, type Value, given } from './value';
import { SYSTEM_FIRST_DAY, weekdayOf, weekOfYear } from './week';

type Interval = 'yyyy' | 'q' | 'm' | 'y' | 'd' | 'w' | 'ww' | 'h' | 'n' | 's';
const INTERVALS = new Set<string>(['yyyy', 'q', 'm', 'y', 'd', 'w', 'ww', 'h', 'n', 's']);

/** Implicit String arguments do not accept the Error values that an explicit CStr formats. */
function intervalText(value: Value, env: VbaEnv): string {
	const resolved = scalar(value);
	if (resolved.vt === VT.Error) throw new VbaRuntimeError(13);
	return toStr(resolved, env);
}

function parseInterval(name: string): Interval {
	const s = name.toLowerCase();
	if (!INTERVALS.has(s)) throw new VbaRuntimeError(5);
	return s as Interval;
}

/** A serial as a continuous count of days (the time always moves forward). */
export const linear = (serial: number): number => {
	const day = Math.trunc(serial);
	return serial >= 0 ? serial : day - (serial - day);
};

/** The serial of a continuous day count. */
export function fromLinear(x: number): number {
	const day = Math.floor(x);
	return combine(day, x - day);
}

/** Whole seconds of a serial on the continuous scale. */
const seconds = (serial: number): number => Math.round(linear(serial) * 86_400);

function checkResult(serial: number): Value {
	if (!isDateResult(serial)) throw new VbaRuntimeError(5);
	return vDate(serial);
}

/** `DateAdd(interval, number, date)`. */
export function dateAdd(
	interval: Value,
	number: Value,
	date: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Excel truncates the Double count before checking the signed Long range.
	const n = Math.trunc(toDbl(number, env));
	const name = intervalText(interval, env);
	if (!Number.isFinite(n) || n < -2_147_483_648 || n > 2_147_483_647) throw new VbaRuntimeError(6);
	const d = dateArg(date, env);
	if (d === undefined) return NULL;
	const unit = parseInterval(name);
	if (unit === 'yyyy' || unit === 'q' || unit === 'm') {
		const months = n * (unit === 'yyyy' ? 12 : unit === 'q' ? 3 : 1);
		// Keep the day and time at the same precision; dateParts rounds through midnight.
		const day = Math.trunc(d);
		const p = dateParts(day, env.locale);
		const total = p.year * 12 + (p.month - 1) + months;
		const y = Math.floor(total / 12);
		const m = total - y * 12 + 1;
		if (y < 100 || y > 9999) throw new VbaRuntimeError(5);
		const last = dateParts(serialDay(y, m + 1, 0, env.locale), env.locale).day;
		const dayNo = Math.min(p.day, last);
		const time = Math.abs(d - day);
		return checkResult(combine(serialDay(y, m, dayNo, env.locale), time));
	}
	if (unit === 'h' || unit === 'n' || unit === 's') {
		// Shift the time fraction without rounding the base date to whole seconds.
		const unitsPerDay = unit === 'h' ? 24 : unit === 'n' ? 1440 : 86_400;
		const day = Math.trunc(d);
		const time = Math.abs(d - day) + (n % unitsPerDay) / unitsPerDay;
		const carry = Math.floor(time);
		return checkResult(combine(day + Math.trunc(n / unitsPerDay) + carry, time - carry));
	}
	return checkResult(fromLinear(linear(d) + n * (unit === 'ww' ? 7 : 1)));
}

/**
 * The hours, minutes or seconds (`size` seconds each) from the epoch to a date, for DateDiff.
 * Office counts a date strictly between -1 and 0 (the hours of 1899-12-30 stored as a negative
 * serial) one unit short; observed, and reproduced here.
 */
const clockUnits = (serial: number, size: number): number =>
	Math.floor(seconds(serial) / size) - (serial > -1 && serial < 0 ? 1 : 0);

/** DateDiff day and seven-day intervals round the magnitude before reapplying the sign. */
const diffDay = (serial: number): number =>
	serial < 0 ? -splitSerial(-serial).day : splitSerial(serial).day;

/** `DateDiff(interval, date1, date2, [firstdayofweek], [firstweekofyear])`: a Long. */
export function dateDiff(
	interval: Value,
	date1: Value,
	date2: Value,
	firstDay?: Value,
	firstWeek?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Office coerces the optional Long arguments even when the interval ignores them.
	if (given(firstWeek)) toLng(firstWeek, env);
	const fd = given(firstDay) ? toLng(firstDay, env) : 1;
	const name = intervalText(interval, env);
	if (date1.vt === VT.Null || date2.vt === VT.Null) return NULL;
	const a = dateArg(date1, env);
	const b = dateArg(date2, env);
	if (a === undefined || b === undefined) return NULL;
	const unit = parseInterval(name);
	if (unit === 'ww' && (fd < 0 || fd > 7)) throw new VbaRuntimeError(5);
	const pa = dateParts(a, env.locale);
	const pb = dateParts(b, env.locale);
	let r: number;
	switch (unit) {
		case 'yyyy':
			r = pb.year - pa.year;
			break;
		case 'q':
			r =
				pb.year * 4 +
				Math.floor((pb.month - 1) / 3) -
				(pa.year * 4 + Math.floor((pa.month - 1) / 3));
			break;
		case 'm':
			r = pb.year * 12 + pb.month - (pa.year * 12 + pa.month);
			break;
		case 'y':
		case 'd':
			r = diffDay(b) - diffDay(a);
			break;
		case 'w':
			r = Math.trunc((diffDay(b) - diffDay(a)) / 7);
			break;
		case 'ww': {
			// Count the first days of the week passed: weeks starting on `fd`.
			const shift = (x: number): number =>
				Math.floor(
					(splitSerial(x).day - weekStartOffset(fd || env.locale.firstDay || SYSTEM_FIRST_DAY)) / 7,
				);
			r = shift(b) - shift(a);
			break;
		}
		case 'h':
			r = clockUnits(b, 3600) - clockUnits(a, 3600);
			break;
		case 'n':
			r = clockUnits(b, 60) - clockUnits(a, 60);
			break;
		default:
			r = clockUnits(b, 1) - clockUnits(a, 1);
	}
	// A count beyond a Long comes back as a Double (DateDiff("s", #1/1/100#, #12/31/9999#)).
	return r < -2_147_483_648 || r > 2_147_483_647 ? vDbl(r) : vLng(r);
}

/** A serial day that falls on weekday `fd` (1 = Sunday): serial 1 is a Sunday. */
const weekStartOffset = (fd: number): number => fd;

/** `DatePart(interval, date, [firstdayofweek], [firstweekofyear])`: an Integer. */
export function datePart(
	interval: Value,
	date: Value,
	firstDay?: Value,
	firstWeek?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Excel coerces both optional calendar values to Long before looking at the date.
	const fw = given(firstWeek) ? toLng(firstWeek, env) : 1;
	const fd = given(firstDay) ? toLng(firstDay, env) : 1;
	const name = intervalText(interval, env);
	if (date.vt === VT.Null) return NULL;
	const unit = parseInterval(name);
	const d = dateArg(date, env);
	if (d === undefined) return NULL;
	if ((unit === 'w' || unit === 'ww') && (fd < 0 || fd > 7)) throw new VbaRuntimeError(5);
	if (unit === 'ww' && (fw < 0 || fw > 3)) throw new VbaRuntimeError(5);
	const p = dateParts(d, env.locale);
	switch (unit) {
		case 'yyyy':
			return vInt(p.year);
		case 'q':
			return vInt(Math.floor((p.month - 1) / 3) + 1);
		case 'm':
			return vInt(p.month);
		case 'y':
			return vInt(splitSerial(d).day - serialDay(p.year, 1, 1, env.locale) + 1);
		case 'd':
			return vInt(p.day);
		case 'w':
			return vInt(weekdayOf(d, fd, env.locale));
		case 'ww':
			return vInt(weekOfYear(splitSerial(d).day, fd, fw, false, env.locale));
		case 'h':
			return vInt(p.hour);
		case 'n':
			return vInt(p.minute);
		default:
			return vInt(p.second);
	}
}
