// VBA's Format and Format$ ([MS-VBAL] 6.1.2.11.1 Format, and Microsoft's Format function
// reference): named formats, custom number, date/time and string formats with up to four
// sections, and Format without a format string.
import { scalar, toInt, toStr } from './coerce';
import { VbaRuntimeError } from './errors';
import { dateToStr } from './date-text';
import { renderDate } from './format-date';
import {
	DATE_NAMES,
	NUMBER_NAMES,
	exactOf,
	generalNumber,
	namedDate,
	namedNumberFormat,
	serialOf,
} from './format-named';
import {
	isZero,
	parseNumberSection,
	prepare,
	renderNumber,
	type NumberSection,
} from './format-number';
import { renderString } from './format-string';
import { hasEras, hasLocalNames } from './eras';
import { formatKind, lexSection, splitSections } from './format-tokens';
import { checkStringLength } from './limits';
import { chargeWork, DEFAULT_ENV, type VbaEnv } from './env';
import { vStr, type Value, given } from './value';

/**
 * Longest format string read: each character costs several objects while the format is worked out,
 * so a longer one raises Out of memory (7), as an over-long RegExp pattern does. The reference
 * says Format cuts its format at 257 characters, but Excel applies one of 302 in full.
 */
export const MAX_FORMAT_LENGTH = 1_048_576;

/**
 * Formats a value with a format string: the pure core of Format, for executors that hold JS
 * values. `firstDay` and `firstWeek` are the VbDayOfWeek and VbFirstWeekOfYear numbers.
 */
export function formatValue(
	value: Value,
	fmt: string,
	firstDay: number,
	firstWeek: number,
	env: VbaEnv = DEFAULT_ENV,
): string {
	if (fmt.length > MAX_FORMAT_LENGTH) throw new VbaRuntimeError(7);
	chargeWork(env, fmt.length);
	const v = value.vt === 9 ? scalar(value) : value;
	if (v.vt === 8192 || v.vt === 36) throw new VbaRuntimeError(13);
	const out = formatScalar(v, fmt, firstDay, firstWeek, env);
	checkStringLength(out.length, env.limits);
	return out;
}

function formatScalar(
	v: Value,
	fmt: string,
	firstDay: number,
	firstWeek: number,
	env: VbaEnv,
): string {
	const loc = env.locale;
	const nothing = v.vt === 0 || v.vt === 1;
	if (fmt === '') {
		if (nothing) return '';
		// Format pads the year to four digits where CStr does not ("0100-01-01" vs "100-01-02").
		return v.vt === 7 ? dateToStr(v.v, loc, true) : toStr(v, env);
	}
	const name = fmt.toLowerCase();
	if (NUMBER_NAMES.has(name)) {
		if (nothing) return '';
		if (name === 'general number') return generalNumber(v, env);
		const e = exactOf(v, env);
		if (!e) return toStr(v, env);
		const named = namedNumberFormat(name, loc);
		if (Array.isArray(named)) return isZero(e) ? named[1] : named[0];
		return formatNumberSections(v, splitSections(named as string), env);
	}
	if (DATE_NAMES.has(name)) {
		if (nothing) return '';
		const serial = serialOf(v, env);
		return serial === undefined ? toStr(v, env) : (namedDate(name, serial, loc) ?? '');
	}
	const sections = splitSections(fmt);
	const lexed = sections.map(lexSection);
	switch (formatKind(lexed, { eras: hasEras(loc), names: hasLocalNames(loc) })) {
		case 'string': {
			const text = nothing ? '' : toStr(v, env);
			chargeWork(env, text.length);
			const chars = text === '' && lexed.length > 1 ? lexed[1] : lexed[0];
			return renderString(text, chars ?? [], env.limits);
		}
		case 'date': {
			if (nothing) return '';
			const serial = serialOf(v, env);
			if (serial === undefined) return toStr(v, env);
			const pick = (i: number): string | undefined => (sections[i] ? sections[i] : undefined);
			const section =
				(serial < 0 ? pick(1) : serial === 0 ? pick(2) : undefined) ?? sections[0] ?? '';
			return renderDate(serial, section, loc, { firstDay, firstWeek, limits: env.limits });
		}
		default:
			return formatNumberSections(v, sections, env);
	}
}

/** Applies a custom number format's sections (positive; negative; zero; Null). */
function formatNumberSections(v: Value, sections: readonly string[], env: VbaEnv): string {
	const { locale: loc, limits } = env;
	const secs: NumberSection[] = sections.slice(0, 4).map((s) => parseNumberSection(lexSection(s)));
	const first = secs[0] as NumberSection;
	if (v.vt === 0 || v.vt === 1) {
		const nullSec = secs[3];
		return nullSec
			? renderNumber(nullSec, prepare(nullSec, { neg: false, m: 0n, s: 0 }), loc, limits)
			: '';
	}
	const e = exactOf(v, env);
	if (!e) return toStr(v, env);
	const negative = e.neg && !isZero(e);
	const negSec = secs[1] && !secs[1].empty ? secs[1] : undefined;
	let sec = negative ? (negSec ?? first) : first;
	let sign = negative && !negSec;
	let prepared = prepare(sec, e);
	if (isZero(prepared)) {
		sign = false;
		const zeroSec = secs[2];
		if (zeroSec && !zeroSec.empty) {
			sec = zeroSec;
			prepared = prepare(sec, e);
		}
	}
	if (sec.empty) return '';
	return (sign ? '-' : '') + renderNumber(sec, prepared, loc, limits);
}

function weekArgs(
	firstDayOfWeek: Value | undefined,
	firstWeekOfYear: Value | undefined,
	env: VbaEnv,
): [number, number] {
	const day = given(firstDayOfWeek) ? toInt(firstDayOfWeek, env) : 1;
	const week = given(firstWeekOfYear) ? toInt(firstWeekOfYear, env) : 1;
	if (day < 0 || day > 7 || week < 0 || week > 3) throw new VbaRuntimeError(5);
	return [day, week];
}

function run(
	expr: Value,
	fmt: Value | undefined,
	d: Value | undefined,
	w: Value | undefined,
	env: VbaEnv,
): Value {
	const [firstDay, firstWeek] = weekArgs(d, w, env);
	// An Empty format is no format; a Null one raises 94 (Format(5, Null)).
	const f = given(fmt) && fmt.vt !== 0 ? toStr(fmt, env) : '';
	return vStr(formatValue(expr, f, firstDay, firstWeek, env));
}

/** `Format(expr, [format], [firstdayofweek], [firstweekofyear])`: a Variant String. */
export const format = (
	expr: Value,
	fmt?: Value,
	firstDayOfWeek?: Value,
	firstWeekOfYear?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value => run(expr, fmt, firstDayOfWeek, firstWeekOfYear, env);

/** `Format$`: the same text as a String. */
export const formatS = (
	expr: Value,
	fmt?: Value,
	firstDayOfWeek?: Value,
	firstWeekOfYear?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value => run(expr, fmt, firstDayOfWeek, firstWeekOfYear, env);

export { formatCurrency, formatDateTime, formatNumber, formatPercent } from './format-fn';
