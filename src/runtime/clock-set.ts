// The assignable members of VBA's DateTime module: `Date = d`, `Time = t` and `Calendar = c`. The
// sandbox never touches the machine's clock: a program that sets the date or time moves its own
// session's clock, which Now, Date, Time, Timer and the file times it writes then read.
import { scalar, toDate, toInt } from './coerce';
import { partsToSerial, splitSerial } from './date-serial';
import { localNow } from './env';
import { VbaRuntimeError } from './errors';
import { hijriLocale } from './hijri';
import type { VbaSession } from './session';
import { EMPTY, vInt, type Value } from './value';

const DAY = 86_400;
/** `Date` accepts 1 January 1980 to 31 December 2099 (Microsoft's Date statement reference). */
const FIRST_DAY = 29_221;
const LAST_DAY = 73_050;

/** Moves the session's clock so its local time reads `day` and `seconds` past midnight. */
function move(s: VbaSession, day: number | null, seconds: number | null): Value {
	const t = localNow(s);
	const today = partsToSerial(t.year, t.month, t.day);
	const now = t.hour * 3600 + t.minute * 60 + t.second;
	const before = s.utcOffset(s.clock());
	s.clockAdjust.millis += ((day ?? today) - today) * DAY * 1000 + ((seconds ?? now) - now) * 1000;
	// The new date may lie on the other side of a daylight saving change.
	s.clockAdjust.millis += (before - s.utcOffset(s.clock())) * 60_000;
	return EMPTY;
}

function dateOf(s: VbaSession, value: Value): { day: number; seconds: number } {
	const v = scalar(value);
	if (v.vt === 1) throw new VbaRuntimeError(94);
	return splitSerial(toDate(v, s));
}

/** `Date = value`, `Date$ = value`: the time of day stays. Error 5 outside 1980 to 2099. */
export function setDate(s: VbaSession, value: Value): Value {
	const { day } = dateOf(s, value);
	if (day < FIRST_DAY || day > LAST_DAY) throw new VbaRuntimeError(5);
	return move(s, day, null);
}

/** `Time = value`, `Time$ = value`: the date stays. */
export const setTime = (s: VbaSession, value: Value): Value =>
	move(s, null, dateOf(s, value).seconds);

/** `Calendar`: `vbCalGreg` (0) or `vbCalHijri` (1). */
export const calendar = (s: VbaSession): Value => vInt(s.locale.calendar === 'hijri' ? 1 : 0);

/** `Calendar = value`: error 5 for anything but the two calendars. */
export function setCalendar(s: VbaSession, value: Value): Value {
	const n = toInt(scalar(value), s);
	if (n !== 0 && n !== 1) throw new VbaRuntimeError(5);
	s.locale = n === 1 ? hijriLocale(s.calendar.gregorian) : s.calendar.gregorian;
	return EMPTY;
}
