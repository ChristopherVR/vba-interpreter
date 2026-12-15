// Plain Basic calendar operations. Keep the interpreter's Date range and
// Gregorian arithmetic. ISO inputs do not pass through a regional date parser.
import { toDbl, toInt, toStr } from './coerce';
import { dateParts, isDateSerial, serialDay } from './date-serial';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { vDate, vStr, type Value } from './value';

function calendar(year: number, month: number, day: number): number {
	if (year < 100 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31)
		throw new VbaRuntimeError(5);
	return serialDay(year, month, day);
}

/** Plain Basic DateSerial maps 0 to 99 into the twentieth century.
 * A day in 1 to 31 can carry into the next month. */
export function basicDateSerial(y: Value, m: Value, d: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const day = toInt(d, env);
	const month = toInt(m, env);
	const year = toInt(y, env);
	return vDate(calendar(year >= 0 && year < 100 ? year + 1900 : year, month, day));
}

/** CDateFromIso accepts complete four-digit Gregorian dates, with or
 * without hyphens. Unlike DateSerial it rejects nonexistent days. */
export function basicCDateFromIso(value: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const text = toStr(value, env);
	if (text.length !== 8 && text.length !== 10) throw new VbaRuntimeError(5);
	const match = /^(\d{4})(-?)(\d{2})\2(\d{2})$/.exec(text);
	if (!match) throw new VbaRuntimeError(5);
	const day = Number(match[4]);
	const serial = calendar(Number(match[1]), Number(match[3]), day);
	if (dateParts(serial).day !== day) throw new VbaRuntimeError(5);
	return vDate(serial);
}

/** CDateToIso returns the compact YYYYMMDD form of a serial date. */
export function basicCDateToIso(value: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const serial = toDbl(value, env);
	if (!isDateSerial(serial)) throw new VbaRuntimeError(5);
	const { year, month, day } = dateParts(Math.trunc(serial));
	checkStringLength(8, env.limits);
	return vStr(
		String(year).padStart(4, '0') + String(month).padStart(2, '0') + String(day).padStart(2, '0'),
	);
}
