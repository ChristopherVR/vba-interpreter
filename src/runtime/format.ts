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
import { formatKind, lexSection, splitSections } from './format-tokens';
import { checkStringLength, DEFAULT_LIMITS, type VbaLimits } from './limits';
import type { VbaLocale } from './locale';
import { DEFAULT_ENV, given, type VbaEnv } from './session';
import { vStr, type Value } from './value';

/**
 * Formats a value with a format string: the pure core of Format, for executors that hold JS
 * values. `firstDay` and `firstWeek` are the VbDayOfWeek and VbFirstWeekOfYear numbers.
 */
export function formatValue(
	value: Value,
	fmt: string,
	firstDay: number,
	firstWeek: number,
	loc: VbaLocale,
	limits: VbaLimits = DEFAULT_LIMITS,
): string {
	const v = value.vt === 9 ? scalar(value) : value;
	if (v.vt === 8192 || v.vt === 36) throw new VbaRuntimeError(13);
	const out = formatScalar(v, fmt, firstDay, firstWeek, loc, limits);
	checkStringLength(out.length, limits);
	return out;
}

function formatScalar(
	v: Value,
	fmt: string,
	firstDay: number,
	firstWeek: number,
	loc: VbaLocale,
	limits: VbaLimits,
): string {
	const nothing = v.vt === 0 || v.vt === 1;
	if (fmt === '') {
		if (nothing) return '';
		// Format pads the year to four digits where CStr does not ("0100-01-01" vs "100-01-02").
		return v.vt === 7 ? dateToStr(v.v, loc, true) : toStr(v, loc);
	}
	const name = fmt.toLowerCase();
	if (NUMBER_NAMES.has(name)) {
		if (nothing) return '';
		if (name === 'general number') return generalNumber(v, loc);
		const e = exactOf(v, loc);
		if (!e) return toStr(v, loc);
		const named = namedNumberFormat(name, loc);
		if (Array.isArray(named)) return isZero(e) ? named[1] : named[0];
		return formatNumberSections(v, splitSections(named as string), loc, limits);
	}
	if (DATE_NAMES.has(name)) {
		if (nothing) return '';
		const serial = serialOf(v, loc);
		return serial === undefined ? toStr(v, loc) : (namedDate(name, serial, loc) ?? '');
	}
	const sections = splitSections(fmt);
	const lexed = sections.map(lexSection);
	switch (formatKind(lexed)) {
		case 'string': {
			const text = nothing ? '' : toStr(v, loc);
			const chars = text === '' && lexed.length > 1 ? lexed[1] : lexed[0];
			return renderString(text, chars ?? []);
		}
		case 'date': {
			if (nothing) return '';
			const serial = serialOf(v, loc);
			if (serial === undefined) return toStr(v, loc);
			const pick = (i: number): string | undefined => (sections[i] ? sections[i] : undefined);
			const section =
				(serial < 0 ? pick(1) : serial === 0 ? pick(2) : undefined) ?? sections[0] ?? '';
			return renderDate(serial, section, loc, { firstDay, firstWeek });
		}
		default:
			return formatNumberSections(v, sections, loc, limits);
	}
}

/** Applies a custom number format's sections (positive; negative; zero; Null). */
function formatNumberSections(
	v: Value,
	sections: readonly string[],
	loc: VbaLocale,
	limits: VbaLimits,
): string {
	const secs: NumberSection[] = sections.slice(0, 4).map((s) => parseNumberSection(lexSection(s)));
	const first = secs[0] as NumberSection;
	if (v.vt === 0 || v.vt === 1) {
		const nullSec = secs[3];
		return nullSec
			? renderNumber(nullSec, prepare(nullSec, { neg: false, m: 0n, s: 0 }), loc, limits)
			: '';
	}
	const e = exactOf(v, loc);
	if (!e) return toStr(v, loc);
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

function weekArgs(firstDayOfWeek?: Value, firstWeekOfYear?: Value): [number, number] {
	const day = given(firstDayOfWeek) ? toInt(firstDayOfWeek) : 1;
	const week = given(firstWeekOfYear) ? toInt(firstWeekOfYear) : 1;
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
	const [firstDay, firstWeek] = weekArgs(d, w);
	const f = given(fmt) ? (fmt.vt === 1 || fmt.vt === 0 ? '' : toStr(fmt, env.locale)) : '';
	return vStr(formatValue(expr, f, firstDay, firstWeek, env.locale, env.limits));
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
