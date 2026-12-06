// DateAdd, DateDiff and DatePart ([MS-VBAL] 6.1.2.4.1.1-3).
import { toDbl, toStr } from './coerce';
import { combine, dateParts, DATE_MAX, DATE_MIN, partsToSerial, serialDay } from './date-serial';
import { dateArg, dayOfWeekArg } from './datetime';
import { VbaRuntimeError } from './errors';
import { roundEven } from './fixed';
import { DEFAULT_ENV, given, type VbaEnv } from './session';
import { NULL, vDate, vDbl, vInt, vLng, type Value } from './value';
import { weekdayOf, weekOfYear } from './week';

type Interval = 'yyyy' | 'q' | 'm' | 'y' | 'd' | 'w' | 'ww' | 'h' | 'n' | 's';
const INTERVALS = new Set<string>(['yyyy', 'q', 'm', 'y', 'd', 'w', 'ww', 'h', 'n', 's']);

function intervalArg(v: Value, env: VbaEnv): Interval {
	const s = toStr(v, env.locale).toLowerCase();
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
	if (!(serial >= DATE_MIN && serial <= DATE_MAX)) throw new VbaRuntimeError(5);
	return vDate(serial);
}

/** `DateAdd(interval, number, date)`. */
export function dateAdd(
	interval: Value,
	number: Value,
	date: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const unit = intervalArg(interval, env);
	const n0 = toDbl(number, env.locale);
	const d = dateArg(date, env);
	if (d === undefined) return NULL;
	if (!Number.isFinite(n0)) throw new VbaRuntimeError(6);
	const n = Math.trunc(n0);
	if (unit === 'yyyy' || unit === 'q' || unit === 'm') {
		const months = n * (unit === 'yyyy' ? 12 : unit === 'q' ? 3 : 1);
		const p = dateParts(d);
		const total = p.year * 12 + (p.month - 1) + months;
		const y = Math.floor(total / 12);
		const m = total - y * 12 + 1;
		if (y < 100 || y > 9999) throw new VbaRuntimeError(5);
		const last = dateParts(partsToSerial(y, m + 1, 0)).day;
		const dayNo = Math.min(p.day, last);
		const time = linear(d) - Math.floor(linear(d));
		return checkResult(combine(serialDay(y, m, dayNo), time));
	}
	const perDay: Record<string, number> = {
		y: 1,
		d: 1,
		w: 1,
		ww: 7,
		h: 1 / 24,
		n: 1 / 1440,
		s: 1 / 86_400,
	};
	if (unit === 'h' || unit === 'n' || unit === 's') {
		const step = unit === 'h' ? 3600 : unit === 'n' ? 60 : 1;
		const total = seconds(d) + n * step;
		return checkResult(fromLinear(total / 86_400));
	}
	return checkResult(fromLinear(linear(d) + n * (perDay[unit] ?? 1)));
}

/**
 * The hours, minutes or seconds (`size` seconds each) from the epoch to a date, for DateDiff.
 * Office counts a date strictly between -1 and 0 (the hours of 1899-12-30 stored as a negative
 * serial) one unit short; observed, and reproduced here.
 */
const clockUnits = (serial: number, size: number): number =>
	Math.floor(seconds(serial) / size) - (serial > -1 && serial < 0 ? 1 : 0);

/** The serial day (the date part) of a serial. */
const dayOf = (serial: number): number => Math.floor(linear(serial));

/** `DateDiff(interval, date1, date2, [firstdayofweek], [firstweekofyear])`: a Long. */
export function dateDiff(
	interval: Value,
	date1: Value,
	date2: Value,
	firstDay?: Value,
	firstWeek?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const unit = intervalArg(interval, env);
	// The week arguments are only read (and checked) for the intervals that use them.
	const fd = unit === 'ww' ? dayOfWeekArg(firstDay, 1, env) || 1 : 1;
	if (unit === 'ww') weekArg(firstWeek, env);
	const a = dateArg(date1, env);
	const b = dateArg(date2, env);
	if (a === undefined || b === undefined) return NULL;
	const pa = dateParts(a);
	const pb = dateParts(b);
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
			r = dayOf(b) - dayOf(a);
			break;
		case 'w':
			r = Math.trunc((dayOf(b) - dayOf(a)) / 7);
			break;
		case 'ww': {
			// Count the first days of the week passed: weeks starting on `fd`.
			const shift = (x: number): number => Math.floor((dayOf(x) - weekStartOffset(fd)) / 7);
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

function weekArg(v: Value | undefined, env: VbaEnv): number {
	if (!given(v)) return 1;
	const n = roundEven(toDbl(v, env.locale));
	if (n < 0 || n > 3) throw new VbaRuntimeError(5);
	return n;
}

/** `DatePart(interval, date, [firstdayofweek], [firstweekofyear])`: an Integer. */
export function datePart(
	interval: Value,
	date: Value,
	firstDay?: Value,
	firstWeek?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const unit = intervalArg(interval, env);
	const fd = dayOfWeekArg(firstDay, 1, env);
	const fw = weekArg(firstWeek, env);
	const d = dateArg(date, env);
	if (d === undefined) return NULL;
	const p = dateParts(d);
	switch (unit) {
		case 'yyyy':
			return vInt(p.year);
		case 'q':
			return vInt(Math.floor((p.month - 1) / 3) + 1);
		case 'm':
			return vInt(p.month);
		case 'y':
			return vInt(dayOf(d) - serialDay(p.year, 1, 1) + 1);
		case 'd':
			return vInt(p.day);
		case 'w':
			return vInt(weekdayOf(d, fd));
		case 'ww':
			return vInt(weekOfYear(d, fd, fw));
		case 'h':
			return vInt(p.hour);
		case 'n':
			return vInt(p.minute);
		default:
			return vInt(p.second);
	}
}
