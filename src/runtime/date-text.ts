// Dates to and from text under the regional settings ([MS-VBAL] 5.5.1.2.4): the default display
// of a Date (`CStr`), and the date/time parser behind CDate, DateValue, TimeValue and IsDate.
import { checkDate, combine, dateParts, isDateResult, serialDay, splitSerial } from './date-serial';
import { currentYear, DEFAULT_ENV } from './env';
import { eraDate, hasEras } from './eras';
import { HIJRI_TWO_DIGIT_YEAR_MAX, hijriMonthDays } from './hijri';
import { EN_US, type VbaLocale } from './locale';

const pad = (n: number, width = 2): string => n.toString().padStart(width, '0');

/**
 * The last year a two-digit year means (Windows' "When a two-digit year is entered" setting,
 * 2049 by default and on the capture machine): 0..49 is 2000..2049, 50..99 is 1950..1999.
 */
export const TWO_DIGIT_YEAR_MAX = 2049;

/** The two-digit year window of the calendar a locale selects. */
export const twoDigitYearMax = (loc: VbaLocale): number =>
	loc.calendar === 'hijri' ? HIJRI_TWO_DIGIT_YEAR_MAX : TWO_DIGIT_YEAR_MAX;

/**
 * Applies the two-digit year window to a year below 100. DateSerial passes negative years too,
 * and they count back from the window's century (-1 is 1999).
 */
export function windowYear(y: number, max = TWO_DIGIT_YEAR_MAX): number {
	if (y >= 100) return y;
	const century = max - (max % 100);
	return y <= max % 100 ? century + y : century - 100 + y;
}

/**
 * Formats a serial with the locale pattern codes the regional settings use (`d dd ddd dddd m mm
 * mmm mmmm yy yyyy h hh m mm s ss AM/PM`); `m` after `h` (or before `s`) is minutes.
 */
export function formatDatePattern(
	serial: number,
	pattern: string,
	loc: VbaLocale = EN_US,
	padYear = false,
): string {
	// A Date read from a file's bytes can hold a number no date has: error 6.
	const p = dateParts(checkDate(serial), loc);
	const twelve = /AM\/PM|A\/P/i.test(pattern);
	const tokens =
		pattern.match(/AM\/PM|A\/P|d{1,4}|m{1,4}|y{2,4}|h{1,2}|n{1,2}|s{1,2}|[\s\S]/gi) ?? [];
	let out = '';
	let lastWasHour = false;
	tokens.forEach((token, index) => {
		const lower = token.toLowerCase();
		const next = tokens
			.slice(index + 1)
			.find((t) => /^[dmyhns]/i.test(t))?.[0]
			?.toLowerCase();
		const c = lower[0];
		if (c === 'd') {
			out +=
				[String(p.day), pad(p.day), loc.dayAbbr[p.weekday - 1], loc.dayNames[p.weekday - 1]][
					token.length - 1
				] ?? '';
		} else if (c === 'm' && token.length <= 2 && (lastWasHour || next === 's')) {
			out += token.length === 2 ? pad(p.minute) : String(p.minute);
		} else if (c === 'm') {
			out +=
				[String(p.month), pad(p.month), loc.monthAbbr[p.month - 1], loc.monthNames[p.month - 1]][
					token.length - 1
				] ?? '';
		} else if (c === 'y') {
			out += token.length >= 4 ? (padYear ? pad(p.year, 4) : String(p.year)) : pad(p.year % 100);
		} else if (c === 'h') {
			const h = twelve ? p.hour % 12 || 12 : p.hour;
			out += token.length === 2 ? pad(h) : String(h);
		} else if (c === 'n') {
			out += token.length === 2 ? pad(p.minute) : String(p.minute);
		} else if (c === 's') {
			out += token.length === 2 ? pad(p.second) : String(p.second);
		} else if (lower === 'am/pm') {
			out += p.hour < 12 ? loc.am : loc.pm;
		} else if (lower === 'a/p') {
			out += p.hour < 12 ? 'A' : 'P';
		} else {
			out += token;
		}
		if (/^[dmyns]/.test(c ?? '')) lastWasHour = false;
		if (c === 'h') lastWasHour = true;
	});
	return out;
}

/**
 * `CStr` of a Date: the time alone on 1899-12-30, the date alone at midnight, else both. `CStr`
 * writes the year as it is (100-01-01) where `Format` pads it to four digits (0100-01-01): pass
 * `padYear` for Format.
 */
export function dateToStr(serial: number, loc: VbaLocale = EN_US, padYear = false): string {
	const { day, seconds } = splitSerial(serial);
	if (day === 0) return formatDatePattern(serial, loc.longTime, loc);
	const date = formatDatePattern(serial, loc.shortDate, loc, padYear);
	return seconds !== 0 ? `${date} ${formatDatePattern(serial, loc.longTime, loc)}` : date;
}

type DateNum = { value: number; digits: number };

function monthOf(word: string, loc: VbaLocale): number | undefined {
	const lower = word.toLowerCase();
	const english = loc.calendar === 'hijri' ? [] : [EN_US.monthNames, EN_US.monthAbbr];
	for (const names of [loc.monthNames, loc.monthAbbr, ...english]) {
		const index = names.findIndex(
			(n) => n.toLowerCase() === lower || (lower.length >= 3 && n.toLowerCase().startsWith(lower)),
		);
		if (index >= 0) return index + 1;
	}
	return undefined;
}

const leap = (y: number): boolean => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function validYmd(y: number, m: number, d: number, loc: VbaLocale): boolean {
	if (loc.calendar === 'hijri')
		return y >= 1 && y <= 9666 && m >= 1 && m <= 12 && d >= 1 && d <= hijriMonthDays(y, m);
	if (m < 1 || m > 12 || d < 1 || y < 100 || y > 9999) return false;
	return d <= (m === 2 && leap(y) ? 29 : (MONTH_DAYS[m - 1] ?? 0));
}

/** The y/m/d a list of date numbers means, trying the locale order first as VBA does. */
function resolveDate(
	n: readonly DateNum[],
	month: number | undefined,
	loc: VbaLocale,
	year: number,
): [number, number, number] | undefined {
	const yr = (t: DateNum): number =>
		t.digits <= 2 ? windowYear(t.value, twoDigitYearMax(loc)) : t.value;
	const day = (m: number, d: DateNum): [number, number, number] => [year, m, d.value];
	const tries: [number, number, number][] = [];
	const [a, b, c] = n;
	if (month !== undefined) {
		if (n.length === 1 && a)
			// A day that the month does not have is the year: "Feb 30" is 2030-02-01.
			tries.push(...(a.digits > 2 ? [] : [day(month, a)]), [yr(a), month, 1]);
		else if (n.length === 2 && a && b) {
			// A number written with three or more digits is the year; otherwise the locale's order
			// decides which of the two is the year ("5-Jan-20" is 2005-01-20 in y/m/d order).
			const aYear: [number, number, number] = [yr(a), month, b.value];
			const bYear: [number, number, number] = [yr(b), month, a.value];
			if (b.digits > 2) tries.push(bYear);
			else if (a.digits > 2) tries.push(aYear);
			else if (loc.dateOrder === 'ymd') tries.push(aYear, bYear);
			else tries.push(bYear, aYear);
		} else return undefined;
	} else if (n.length === 3 && a && b && c) {
		if (a.digits > 2) tries.push([yr(a), b.value, c.value]);
		const orders = {
			mdy: [yr(c), a.value, b.value],
			dmy: [yr(c), b.value, a.value],
			ymd: [yr(a), b.value, c.value],
		} as const;
		tries.push([...orders[loc.dateOrder]], [...orders.mdy], [...orders.dmy], [...orders.ymd]);
	} else if (n.length === 2 && a && b) {
		if (b.value > 31 || b.digits > 2) tries.push([yr(b), a.value, 1]);
		if (a.value > 31 || a.digits > 2) tries.push([yr(a), b.value, 1]);
		const md: [number, number, number] =
			loc.dateOrder === 'dmy' ? [year, b.value, a.value] : [year, a.value, b.value];
		// Numbers that are no month and day of this year are a month and a year: "4/31" is 2031-04-01.
		tries.push(md, [year, md[2], md[1]], [yr(b), a.value, 1], [yr(a), b.value, 1]);
	} else return undefined;
	return tries.find(([y, m, d]) => validYmd(y, m, d, loc));
}

/** The time a list of h[:m[:s]] numbers means, with an optional AM/PM; undefined if invalid. */
function resolveTime(nums: readonly number[], pm: boolean | undefined): number | undefined {
	const [h = 0, m = 0, s = 0] = nums;
	if (nums.length > 3 || m > 59 || s > 59) return undefined;
	let hour = h;
	// AM/PM only moves 12 AM to 0 and 1..11 PM to 13..23; "13:00 PM" stays 13:00.
	if (pm === false && hour === 12) hour = 0;
	else if (pm === true && hour < 12) hour += 12;
	if (hour > 23) return undefined;
	return (hour * 3600 + m * 60 + s) / 86_400;
}

/** `2024年3月4日`, `2024년 3월 4일`: numbers followed by the locale's words for the parts. */
function eastAsianDate(text: string, loc: VbaLocale): string {
	const written = /^(ja|zh)-/.test(loc.tag)
		? /^(\d{1,4})年(\d{1,2})月(\d{1,2})日(?=\s|$)/u
		: loc.tag === 'ko-KR'
			? /^(\d{1,4})년 ?(\d{1,2})월 ?(\d{1,2})일(?=\s|$)/u
			: undefined;
	return written ? text.replace(written, '$1/$2/$3') : text;
}

/**
 * Parses a date, a time, or a date and time as CDate and IsDate do. Returns the serial, or
 * undefined when the text is not a date. Pure numbers are not dates here (CDate falls back to the
 * number itself). The colon and, unless it separates dates in the locale, the period separate
 * time fields ("2.5" is 2:05 AM); slashes, hyphens, commas and spaces separate date fields.
 * Weekday names are refused, as VBA does.
 * @param year the year a date without one takes (the session's current year).
 */
export function parseDate(
	text: string,
	loc: VbaLocale = EN_US,
	year = currentYear(DEFAULT_ENV),
): number | undefined {
	const source = text.trim();
	if (source === '' || source.length > 64) return undefined;
	const dateText = (hasEras(loc) ? eraDate(source) : undefined) ?? eastAsianDate(source, loc);
	const parts = dateText.normalize('NFC').match(/\d+|[\p{L}\p{M}]+|[:/.,\- ]+|\S/gu) ?? [];
	const timeSeps = new Set([':', loc.timeSep, ...(loc.dateSep === '.' ? [] : ['.'])]);
	const isTimeSep = (sep: string | undefined): boolean => timeSeps.has(sep?.trim() ?? '');
	const dateNums: DateNum[] = [];
	const timeNums: number[] = [];
	let pm: boolean | undefined;
	let month: number | undefined;
	for (let i = 0; i < parts.length; i++) {
		const part = parts[i] ?? '';
		if (/^\d+$/.test(part)) {
			const inTime = isTimeSep(parts[i + 1]) || (isTimeSep(parts[i - 1]) && timeNums.length > 0);
			if (!inTime) dateNums.push({ value: Number(part), digits: part.length });
			else if (part.length > 2) return undefined;
			else timeNums.push(Number(part));
		} else if (/^[\p{L}\p{M}]+$/u.test(part)) {
			const lower = part.toLowerCase();
			if (pm !== undefined) return undefined;
			if (lower === loc.am.toLowerCase() || lower === 'am' || lower === 'a') pm = false;
			else if (lower === loc.pm.toLowerCase() || lower === 'pm' || lower === 'p') pm = true;
			else {
				const m = monthOf(part, loc);
				if (m === undefined || month !== undefined) return undefined;
				month = m;
			}
		} else if (!/^[:/.,\- ]+$/.test(part) && part.trim() !== loc.dateSep) return undefined;
	}
	// A bare number with AM/PM is an hour ("2 PM").
	if (pm !== undefined && timeNums.length === 0 && month === undefined && dateNums.length === 1) {
		timeNums.push(dateNums[0]?.value ?? 0);
		dateNums.length = 0;
	}
	if (pm !== undefined && timeNums.length === 0) return undefined;
	const time = timeNums.length > 0 ? resolveTime(timeNums, pm) : 0;
	if (time === undefined) return undefined;
	if (dateNums.length === 0 && month === undefined) return timeNums.length > 0 ? time : undefined;
	if (dateNums.length === 1 && month === undefined) return undefined;
	const ymd = resolveDate(dateNums, month, loc, year);
	if (!ymd) return undefined;
	const serial = combine(serialDay(ymd[0], ymd[1], ymd[2], loc), time);
	return isDateResult(serial) ? serial : undefined;
}
