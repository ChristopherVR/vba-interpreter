// FormatNumber, FormatCurrency, FormatPercent and FormatDateTime (Microsoft's VBA function
// reference). Tristate arguments: -1 True, 0 False, -2 the regional default.
//
// The digits argument is read as Office does (office-capture/expected/review.json): -1 is the
// regional default, below that error 5; FormatNumber and FormatPercent keep it modulo 256 and show
// the decimal symbol for any positive count (FormatNumber(1.5, 256) is "2."), FormatCurrency
// raises 5 from 256 up.
import { scalar, toDate, toDbl, toLng } from './coerce';
import { checkDate } from './date-serial';
import { parseDate } from './date-text';
import { VbaRuntimeError } from './errors';
import { generalDate, longDate, longTime, renderDate, shortDate } from './format-date';
import { currencyText, exactOf, numberBody, roundsToZero } from './format-named';
import { shift, type Exact } from './format-number';
import { currentYear, DEFAULT_ENV, type VbaEnv } from './env';
import { checkStringLength } from './limits';
import { EMPTY_STR, VT, vStr, type Value, given } from './value';

type TriState = -2 | -1 | 0;

interface NumberArgs {
	readonly e: Exact;
	/** Decimals shown, 0 to 255. */
	readonly digits: number;
	/** The decimal symbol is shown (even with no decimals). */
	readonly point: boolean;
	readonly leading: boolean;
	readonly parens: TriState;
	readonly grouped: boolean;
}

const optionLong = (v: Value | undefined, fallback: number, env: VbaEnv): number =>
	given(v) ? toLng(v, env) : fallback;

const isTriState = (n: number): n is TriState => n === -2 || n === -1 || n === 0;

/** Reads the shared arguments; undefined for Null or Empty (the result is then ""). */
function readArgs(
	expr: Value,
	digits: Value | undefined,
	leading: Value | undefined,
	parens: Value | undefined,
	grouped: Value | undefined,
	defaultDigits: number,
	env: VbaEnv,
	maxDigits = Number.POSITIVE_INFINITY,
): NumberArgs | undefined {
	// Excel coerces the optional Long arguments right to left, then validates them
	// before converting the Variant expression or returning "" for Null or Empty.
	const group = optionLong(grouped, -2, env);
	const negative = optionLong(parens, -2, env);
	const lead = optionLong(leading, -2, env);
	let d = optionLong(digits, -1, env);
	if (d < -1 || d > maxDigits || !isTriState(group) || !isTriState(negative) || !isTriState(lead))
		throw new VbaRuntimeError(5);
	if (expr.vt === VT.Object && expr.v === null) throw new VbaRuntimeError(13);
	const v = expr.vt === VT.Object ? scalar(expr) : expr;
	if (v.vt === VT.Empty || v.vt === VT.Null) return undefined;
	const e = exactOf(v, env);
	// An infinite or NaN number overflows; any other value is not a number.
	if (!e) throw new VbaRuntimeError(v.vt === VT.Single || v.vt === VT.Double ? 6 : 13);
	if (d === -1) d = defaultDigits;
	checkStringLength(d % 256, env.limits);
	return {
		e,
		digits: d % 256,
		point: d > 0,
		leading: lead === -2 ? env.locale.leadingZero : lead === -1,
		parens: negative,
		grouped: group !== 0,
	};
}

const body = (a: NumberArgs, e: Exact, env: VbaEnv): string =>
	numberBody(e, a.digits, a.leading, a.grouped, env.locale, a.point);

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
	const text = body(a, a.e, env);
	if (!a.e.neg || roundsToZero(a.e, a.digits)) return vStr(text);
	return vStr(a.parens === -1 ? `(${text})` : `-${text}`);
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
	const a = readArgs(expr, digits, leading, parens, grouped, env.locale.currencyDigits, env, 255);
	if (!a) return EMPTY_STR;
	const negative = a.e.neg && !roundsToZero(a.e, a.digits);
	return vStr(currencyText(body(a, a.e, env), negative, a.parens, env.locale));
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
	const text = `${body(a, e, env)}%`;
	if (!e.neg || roundsToZero(e, a.digits)) return vStr(text);
	return vStr(a.parens === -1 ? `(${text})` : `-${text}`);
}

/** Variant datetime expressions try a parameterless default property after the format is valid. */
function dateFormatValue(expr: Value): Value {
	if (expr.vt !== VT.Object) return expr;
	if (expr.v === null) throw new VbaRuntimeError(13);
	try {
		return scalar(expr);
	} catch (e) {
		// A parameterized default property cannot supply a date without arguments.
		if (e instanceof VbaRuntimeError && e.number === 450) throw new VbaRuntimeError(438);
		throw e;
	}
}

/** `FormatDateTime(date, [namedFormat])`: 0 general, 1 long date, 2 short date, 3 long time, 4 short time. */
export function formatDateTime(expr: Value, namedFormat?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const kind = optionLong(namedFormat, 0, env);
	if (kind < 0 || kind > 4) throw new VbaRuntimeError(5);
	const v = dateFormatValue(expr);
	if (v.vt === VT.Null) return EMPTY_STR;
	// A calendar date or a numeric serial (including numeric text); overflows are error 6.
	const serial =
		v.vt === VT.String
			? (parseDate(v.v, env.locale, currentYear(env)) ?? checkDate(toDbl(v, env)))
			: toDate(v, env, true);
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
