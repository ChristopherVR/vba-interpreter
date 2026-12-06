// Date literals ([MS-VBAL] 3.3.3): the text between `#`s. The readings follow what the VBA editor
// does with each form (`__fixtures__/office-dates.json`).
import type { DateFieldOrder, DateLiteralOptions } from '../options';
import type { DateParts } from '../tokens';
import { isValidDate, windowYear } from './calendar';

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

interface Item {
	readonly kind: 'number' | 'word' | 'sep' | 'timesep';
	readonly text: string;
}

type NumberPart = { readonly kind: 'number'; readonly value: number; readonly digits: number };
type Part = NumberPart | { readonly kind: 'month'; readonly value: number };
type Ymd = { readonly year: number; readonly month: number; readonly day: number };
type Hms = { readonly hour: number; readonly minute: number; readonly second: number };

const AM_PM = /^(?:am|pm|a|p)$/i;

function splitItems(text: string): Item[] | null {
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

/** Reads the text between the `#`s of a date literal with fixed options. */
export class DateLiteralReader {
	constructor(private readonly options: DateLiteralOptions) {}

	/** The date and time the text names, or null when it is not a valid date literal. */
	read(text: string): DateParts | null {
		if (text.length === 0 || text.length > MAX_DATE_LITERAL_LENGTH) return null;
		const items = splitItems(text);
		if (!items || items.length === 0) return null;
		// The time starts at the number before the first time separator or final am/pm marker.
		let timeStart = items.length;
		for (let i = 0; i < items.length; i++) {
			const item = items[i];
			const marker = item?.kind === 'word' && AM_PM.test(item.text) && i === items.length - 1;
			if (item?.kind === 'timesep' || marker) {
				timeStart = items[i - 1]?.kind === 'number' ? i - 1 : -1;
				break;
			}
		}
		if (timeStart < 0) return null;
		const dateItems = items.slice(0, timeStart);
		const timeItems = items.slice(timeStart);
		const date = dateItems.length > 0 ? this.#date(dateItems) : { year: 1899, month: 12, day: 30 };
		const time = timeItems.length > 0 ? readTime(timeItems) : { hour: 0, minute: 0, second: 0 };
		if (!date || !time) return null;
		return { ...date, ...time, hasDate: dateItems.length > 0, hasTime: timeItems.length > 0 };
	}

	#date(items: readonly Item[]): Ymd | null {
		const parts: Part[] = [];
		let expectPart = true;
		for (const item of items) {
			if (item.kind === 'sep') {
				if (expectPart) return null;
				expectPart = true;
				continue;
			}
			const month = item.kind === 'word' ? monthOf(item.text) : 0;
			if (item.kind === 'number')
				parts.push({ kind: 'number', value: Number(item.text), digits: item.text.length });
			else if (month) parts.push({ kind: 'month', value: month });
			else return null;
			expectPart = false;
		}
		if (expectPart || parts.length < 2 || parts.length > 3) return null;
		const months = parts.filter((part) => part.kind === 'month');
		if (months.length > 1) return null;
		const numbers = parts.filter((part): part is NumberPart => part.kind === 'number');
		const month = months[0];
		const date = month
			? this.#withMonthName(month.value, numbers)
			: numbers.length === 3
				? this.#threeNumbers(numbers)
				: this.#twoNumbers(numbers);
		return date && isValidDate(date.year, date.month, date.day) ? date : null;
	}

	#year(part: NumberPart): number {
		return windowYear(part.value, part.digits, this.options.twoDigitYearMax);
	}

	/** `Jan 2 2003`, `2-Jan-03`, `Jan 2003`, `January 2`, `Jan 32` (the year 2032). */
	#withMonthName(month: number, numbers: readonly NumberPart[]): Ymd | null {
		const [x, y] = numbers;
		if (!x) return null;
		const { currentYear } = this.options;
		if (!y) {
			if (x.digits <= 2 && x.value <= 31 && isValidDate(currentYear, month, x.value))
				return { year: currentYear, month, day: x.value };
			return { year: this.#year(x), month, day: 1 };
		}
		if (x.digits > 2 || x.value > 31) return { year: this.#year(x), month, day: y.value };
		return { year: this.#year(y), month, day: x.value };
	}

	/** Tries each configured order; the first that names a real date wins. */
	#threeNumbers(numbers: readonly NumberPart[]): Ymd | null {
		for (const order of this.options.dateOrder) {
			const date = this.#inOrder(order, numbers);
			if (date && isValidDate(date.year, date.month, date.day)) return date;
		}
		return null;
	}

	#inOrder(order: DateFieldOrder, [a, b, c]: readonly NumberPart[]): Ymd | null {
		if (!a || !b || !c) return null;
		switch (order) {
			case 'mdy':
				return { year: this.#year(c), month: a.value, day: b.value };
			case 'dmy':
				return { year: this.#year(c), month: b.value, day: a.value };
			case 'ymd':
				return { year: this.#year(a), month: b.value, day: c.value };
		}
	}

	/** Month and day of the current year (`12/31`, `31/12`), else month and year (`3/2003`). */
	#twoNumbers([l, m]: readonly NumberPart[]): Ymd | null {
		if (!l || !m) return null;
		const { currentYear } = this.options;
		if (l.value <= 12 && m.digits <= 2 && isValidDate(currentYear, l.value, m.value))
			return { year: currentYear, month: l.value, day: m.value };
		if (l.value <= 12) return { year: this.#year(m), month: l.value, day: 1 };
		if (l.digits <= 2 && m.value <= 12 && isValidDate(currentYear, m.value, l.value))
			return { year: currentYear, month: m.value, day: l.value };
		if (m.value <= 12) return { year: this.#year(l), month: m.value, day: 1 };
		return null;
	}
}

/** The time part (`10:30`, `10:30:15 PM`, `3 pm`, `10.30`, `0:00 PM`) as hours, minutes, seconds. */
function readTime(items: readonly Item[]): Hms | null {
	const values: number[] = [];
	let half: 'a' | 'p' | null = null;
	for (let i = 0; i < items.length; i++) {
		const item = items[i];
		if (!item) return null;
		if (item.kind === 'number') {
			if (items[i - 1]?.kind === 'number') return null;
			values.push(Number(item.text));
		} else if (item.kind === 'timesep') {
			if (items[i - 1]?.kind !== 'number' || items[i + 1]?.kind !== 'number') return null;
		} else if (item.kind === 'word' && i === items.length - 1 && AM_PM.test(item.text)) {
			half = item.text.charAt(0).toLowerCase() === 'p' ? 'p' : 'a';
		} else return null;
	}
	const [hourValue, minute = 0, second = 0] = values;
	if (hourValue === undefined || values.length > 3) return null;
	if (values.length === 1 && half === null) return null;
	let hour = hourValue;
	// The VBA editor applies a marker to hours 0 to 12 (`#0:00 PM#` is noon) and ignores it on a
	// 24-hour time (`#13:00 PM#` is 13:00).
	if (half !== null && hour <= 12) hour = half === 'p' ? (hour % 12) + 12 : hour % 12;
	if (hour > 23 || minute > 59 || second > 59) return null;
	return { hour, minute, second };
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
