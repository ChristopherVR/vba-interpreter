import type { DateParts } from '../tokens';

/** The longest text between the `#`s of a date literal this lexer considers. */
export const MAX_DATE_LITERAL_LENGTH = 64;

const MONTHS = [
	'january',
	'february',
	'march',
	'april',
	'may',
	'june',
	'july',
	'august',
	'september',
	'october',
	'november',
	'december',
];

/** The month (1 to 12) a full or abbreviated English month name gives, or 0. */
function monthOf(word: string): number {
	const lower = word.toLowerCase();
	if (lower.length < 3) return 0;
	const index = MONTHS.findIndex(
		(name) =>
			name === lower || name.slice(0, 3) === lower || (lower === 'sept' && name === 'september'),
	);
	return index + 1;
}

type Part =
	| { readonly kind: 'number'; readonly value: number; readonly digits: number }
	| { readonly kind: 'month'; readonly value: number };

interface Item {
	readonly kind: 'number' | 'word' | 'sep' | 'timesep';
	readonly text: string;
}

function lexDate(text: string): Item[] | null {
	const items: Item[] = [];
	const pattern = /\s*(?:(\d+)|([A-Za-z]+)|([/,-])|([:.]))/y;
	let at = 0;
	while (at < text.length) {
		pattern.lastIndex = at;
		const match = pattern.exec(text);
		if (!match) {
			if (/^\s*$/.test(text.slice(at))) break;
			return null;
		}
		at = pattern.lastIndex;
		if (match[1] !== undefined) items.push({ kind: 'number', text: match[1] });
		else if (match[2] !== undefined) items.push({ kind: 'word', text: match[2] });
		else if (match[3] !== undefined) items.push({ kind: 'sep', text: match[3] });
		else items.push({ kind: 'timesep', text: match[4] ?? ':' });
	}
	return items;
}

function twoDigitYear(part: Part & { kind: 'number' }): number {
	if (part.digits <= 2) return part.value < 30 ? 2000 + part.value : 1900 + part.value;
	return part.value;
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isLeap(year: number): boolean {
	return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysIn(year: number, month: number): number {
	return month === 2 && isLeap(year) ? 29 : (MONTH_DAYS[month - 1] ?? 0);
}

function valid(year: number, month: number, day: number): boolean {
	return (
		year >= 100 &&
		year <= 9999 &&
		month >= 1 &&
		month <= 12 &&
		day >= 1 &&
		day <= daysIn(year, month)
	);
}

type Ymd = { year: number; month: number; day: number };

/** Applies the month/day/year reading order of [MS-VBAL] 3.3.3 to two or three date parts. */
function resolveDate(parts: readonly Part[], currentYear: number): Ymd | null {
	const nums = (p: Part | undefined): (Part & { kind: 'number' }) | null =>
		p?.kind === 'number' ? p : null;
	const monthIndex = parts.findIndex((p) => p.kind === 'month');
	const [a, b, c] = parts;
	if (!a || !b) return null;
	if (monthIndex >= 0) {
		const month = parts[monthIndex]?.value ?? 0;
		const others = parts.filter((_, i) => i !== monthIndex).map(nums);
		if (others.some((p) => p === null)) return null;
		const [x, y] = others as (Part & { kind: 'number' })[];
		if (!x) return null;
		if (!y) {
			if (x.value <= 31 && x.digits <= 2 && valid(currentYear, month, x.value))
				return { year: currentYear, month, day: x.value };
			return { year: twoDigitYear(x), month, day: 1 };
		}
		// Day before year when the month leads (`Jan 2, 2003`) or sits in the middle (`2-Jan-2003`).
		if (x.digits > 2 || x.value > 31) return { year: twoDigitYear(x), month, day: y.value };
		return { year: twoDigitYear(y), month, day: x.value };
	}
	const l = nums(a);
	const m = nums(b);
	if (!l || !m) return null;
	const r = nums(c);
	if (r) {
		if (l.digits > 2 || l.value > 31)
			return { year: twoDigitYear(l), month: m.value, day: r.value };
		const year = twoDigitYear(r);
		if (valid(year, l.value, m.value)) return { year, month: l.value, day: m.value };
		return { year, month: m.value, day: l.value };
	}
	if (l.value <= 12 && m.value <= 31 && m.digits <= 2 && valid(currentYear, l.value, m.value))
		return { year: currentYear, month: l.value, day: m.value };
	if (l.value <= 12) return { year: twoDigitYear(m), month: l.value, day: 1 };
	if (l.value <= 31 && l.digits <= 2 && m.value <= 12)
		return { year: currentYear, month: m.value, day: l.value };
	if (m.value <= 12) return { year: twoDigitYear(l), month: m.value, day: 1 };
	return null;
}

/** The time part (`10:30`, `10:30:15 PM`, `3 pm`, `10.30`) as hours, minutes and seconds. */
function resolveTime(
	items: readonly Item[],
): { hour: number; minute: number; second: number } | null {
	const values: number[] = [];
	let ampm: string | null = null;
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		if (!item) return null;
		if (item.kind === 'number') {
			if (i > 0 && items[i - 1]?.kind === 'number') return null;
			values.push(Number(item.text));
		} else if (item.kind === 'timesep') {
			if (items[i - 1]?.kind !== 'number' || items[i + 1]?.kind !== 'number') return null;
		} else if (
			item.kind === 'word' &&
			i === items.length - 1 &&
			/^(?:am|pm|a|p)$/i.test(item.text)
		) {
			ampm = item.text.charAt(0).toLowerCase();
		} else return null;
	}
	const [hourValue, minute = 0, second = 0] = values;
	if (hourValue === undefined || values.length > 3) return null;
	if (values.length === 1 && ampm === null) return null;
	let hour = hourValue;
	if (ampm !== null) {
		if (hour < 1 || hour > 12) return null;
		hour = ampm === 'p' ? (hour % 12) + 12 : hour % 12;
	}
	if (hour > 23 || minute > 59 || second > 59) return null;
	return { hour, minute, second };
}

/** Days from 1970-01-01 to a proleptic Gregorian date (any year, no two-digit year window). */
function daysFromCivil(year: number, month: number, day: number): number {
	const y = month <= 2 ? year - 1 : year;
	const era = Math.floor(y / 400);
	const yoe = y - era * 400;
	const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
	const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
	return era * 146_097 + doe - 719_468;
}

const OLE_EPOCH = daysFromCivil(1899, 12, 30);

/** The OLE Automation serial of a date and time. Dates before 1899-12-30 count the time back. */
export function dateSerial(parts: Omit<DateParts, 'hasDate' | 'hasTime'>): number {
	const days = daysFromCivil(parts.year, parts.month, parts.day) - OLE_EPOCH;
	const fraction = (parts.hour * 3600 + parts.minute * 60 + parts.second) / 86_400;
	return days >= 0 ? days + fraction : days - fraction;
}

/** Reads the text between the `#`s of a date literal, or null when it is not a valid date. */
export function parseDateText(text: string, currentYear: number): DateParts | null {
	if (text.length === 0 || text.length > MAX_DATE_LITERAL_LENGTH) return null;
	const items = lexDate(text);
	if (!items || items.length === 0) return null;
	// The time starts at the number before the first time separator or am/pm marker.
	let timeStart = items.length;
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		const isMarker =
			item?.kind === 'word' && /^(?:am|pm|a|p)$/i.test(item.text) && i === items.length - 1;
		if (item?.kind === 'timesep' || isMarker) {
			timeStart = items[i - 1]?.kind === 'number' ? i - 1 : -1;
			break;
		}
	}
	if (timeStart < 0) return null;
	const dateItems = items.slice(0, timeStart);
	const timeItems = items.slice(timeStart);
	let ymd: Ymd = { year: 1899, month: 12, day: 30 };
	if (dateItems.length > 0) {
		const parts: Part[] = [];
		let expectPart = true;
		for (const item of dateItems) {
			if (item.kind === 'sep') {
				if (expectPart) return null;
				expectPart = true;
				continue;
			}
			if (!expectPart && item.kind !== 'number' && item.kind !== 'word') return null;
			if (item.kind === 'number')
				parts.push({ kind: 'number', value: Number(item.text), digits: item.text.length });
			else if (item.kind === 'word') {
				const month = monthOf(item.text);
				if (!month) return null;
				parts.push({ kind: 'month', value: month });
			} else return null;
			expectPart = false;
		}
		if (expectPart || parts.length < 2 || parts.length > 3) return null;
		if (parts.filter((p) => p.kind === 'month').length > 1) return null;
		const resolved = resolveDate(parts, currentYear);
		if (!resolved || !valid(resolved.year, resolved.month, resolved.day)) return null;
		ymd = resolved;
	}
	let time = { hour: 0, minute: 0, second: 0 };
	if (timeItems.length > 0) {
		const resolved = resolveTime(timeItems);
		if (!resolved) return null;
		time = resolved;
	}
	return { ...ymd, ...time, hasDate: dateItems.length > 0, hasTime: timeItems.length > 0 };
}

/** The offset of the `#` closing a date literal opened at `open`, within bounds, or -1. */
export function findDateClose(source: string, open: number): number {
	const limit = Math.min(source.length, open + MAX_DATE_LITERAL_LENGTH + 2);
	for (let i = open + 1; i < limit; i++) {
		const ch = source.charAt(i);
		if (ch === '#') return i;
		if (ch === '\n' || ch === '\r') return -1;
	}
	return -1;
}
