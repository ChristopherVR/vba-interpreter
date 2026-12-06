// FormatNumber, FormatCurrency, FormatPercent and FormatDateTime (Microsoft's VBA function
// reference). Tristate arguments: -1 True, 0 False, -2 the regional default.
import { scalar, toDate, toInt } from './coerce';
import { VbaRuntimeError } from './errors';
import { generalDate, longDate, longTime, renderDate, shortDate } from './format-date';
import { currencyText, exactOf, numberBody, roundsToZero } from './format-named';
import { shift, type Exact } from './format-number';
import { checkStringLength } from './limits';
import { DEFAULT_ENV, given, type VbaEnv } from './session';
import { EMPTY_STR, vStr, type Value } from './value';

interface NumberArgs {
	readonly e: Exact;
	readonly digits: number;
	readonly leading: boolean;
	readonly parens: number;
	readonly grouped: boolean;
}

function tristate(v: Value | undefined): number {
	if (!given(v)) return -2;
	const n = toInt(v);
	if (n !== -1 && n !== 0 && n !== -2) return n === 0 ? 0 : -1;
	return n;
}

/** Reads the shared arguments; undefined for Null or Empty (the result is then ""). */
function readArgs(
	expr: Value,
	digits: Value | undefined,
	leading: Value | undefined,
	parens: Value | undefined,
	grouped: Value | undefined,
	defaultDigits: number,
	env: VbaEnv,
): NumberArgs | undefined {
	const v = expr.vt === 9 ? scalar(expr) : expr;
	if (v.vt === 0 || v.vt === 1) return undefined;
	const e = exactOf(v, env.locale);
	if (!e) throw new VbaRuntimeError(13);
	let d = given(digits) ? toInt(digits) : -1;
	if (d < -1) throw new VbaRuntimeError(5);
	if (d === -1) d = defaultDigits;
	checkStringLength(d, env.limits);
	const lead = tristate(leading);
	const group = tristate(grouped);
	return {
		e,
		digits: d,
		leading: lead === -2 ? env.locale.leadingZero : lead === -1,
		parens: tristate(parens),
		grouped: group !== 0,
	};
}

/** `FormatNumber(expr, [digits], [leading], [parens], [group])`. */
export function formatNumber(
	expr: Value,
	digits?: Value,
	leading?: Value,
	parens?: Value,
	grouped?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const a = readArgs(expr, digits, leading, parens, grouped, env.locale.digits, env);
	if (!a) return EMPTY_STR;
	const body = numberBody(a.e, a.digits, a.leading, a.grouped, env.locale);
	if (!a.e.neg || roundsToZero(a.e, a.digits)) return vStr(body);
	return vStr(a.parens === -1 ? `(${body})` : `-${body}`);
}

/** `FormatCurrency(expr, [digits], [leading], [parens], [group])`. */
export function formatCurrency(
	expr: Value,
	digits?: Value,
	leading?: Value,
	parens?: Value,
	grouped?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const a = readArgs(expr, digits, leading, parens, grouped, env.locale.currencyDigits, env);
	if (!a) return EMPTY_STR;
	const body = numberBody(a.e, a.digits, a.leading, a.grouped, env.locale);
	const negative = a.e.neg && !roundsToZero(a.e, a.digits);
	return vStr(currencyText(body, negative, a.parens, env.locale));
}

/** `FormatPercent(expr, [digits], [leading], [parens], [group])`: the value times 100, with "%". */
export function formatPercent(
	expr: Value,
	digits?: Value,
	leading?: Value,
	parens?: Value,
	grouped?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const a = readArgs(expr, digits, leading, parens, grouped, env.locale.digits, env);
	if (!a) return EMPTY_STR;
	const e = shift(a.e, 2);
	const body = `${numberBody(e, a.digits, a.leading, a.grouped, env.locale)}%`;
	if (!e.neg || roundsToZero(e, a.digits)) return vStr(body);
	return vStr(a.parens === -1 ? `(${body})` : `-${body}`);
}

/** `FormatDateTime(date, [namedFormat])`: 0 general, 1 long date, 2 short date, 3 long time, 4 short time. */
export function formatDateTime(expr: Value, namedFormat?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = expr.vt === 9 ? scalar(expr) : expr;
	const kind = given(namedFormat) ? toInt(namedFormat) : 0;
	if (kind < 0 || kind > 4) throw new VbaRuntimeError(5);
	if (v.vt === 0 || v.vt === 1) return EMPTY_STR;
	const serial = toDate(v, env.locale);
	const loc = env.locale;
	switch (kind) {
		case 1:
			return vStr(longDate(serial, loc));
		case 2:
			return vStr(shortDate(serial, loc));
		case 3:
			return vStr(longTime(serial, loc));
		case 4:
			return vStr(renderDate(serial, 'hh:mm', loc, { firstDay: 1, firstWeek: 1 }));
		default:
			return vStr(generalDate(serial, loc));
	}
}
