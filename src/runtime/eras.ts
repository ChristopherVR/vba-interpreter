// The Japanese calendar's eras, in a ja-JP locale: dates written with an era ("令和6年3月4日",
// "R6.3.4", "平成元年5月1日") and the Format symbols g, gg, ggg (era) and e, ee (year in the era).
// The start dates are the ones Windows lists for its Japanese calendar.
import type { VbaLocale } from './locale';

interface Era {
	/** `ggg`, `gg` and `g`. */
	readonly names: readonly [full: string, short: string, letter: string];
	readonly year: number;
	readonly month: number;
	readonly day: number;
}

const ERAS: readonly Era[] = [
	{ names: ['令和', '令', 'R'], year: 2019, month: 5, day: 1 },
	{ names: ['平成', '平', 'H'], year: 1989, month: 1, day: 8 },
	{ names: ['昭和', '昭', 'S'], year: 1926, month: 12, day: 25 },
	{ names: ['大正', '大', 'T'], year: 1912, month: 7, day: 30 },
	{ names: ['明治', '明', 'M'], year: 1868, month: 1, day: 1 },
];

/** Whether the locale writes and reads era dates. */
export const hasEras = (loc: VbaLocale): boolean => loc.tag === 'ja-JP';

/**
 * Whether Format has `aaa`, `aaaa` and `oooo` for the localized day and month names, and keeps
 * `ddd`, `dddd`, `mmm` and `mmmm` English: Japanese, Chinese and Korean systems.
 */
export const hasLocalNames = (loc: VbaLocale): boolean => /^(ja|zh|ko)-/i.test(loc.tag);

/** The era a date falls in; undefined before Meiji. */
export function eraOf(year: number, month: number, day: number) {
	const key = (y: number, m: number, d: number) => y * 10_000 + m * 100 + d;
	const era = ERAS.find((e) => key(year, month, day) >= key(e.year, e.month, e.day));
	return era && { names: era.names, year: year - era.year + 1 };
}

const WRITTEN =
	/^(明治|大正|昭和|平成|令和|[明大昭平令]|[MTSHR])\s?(元|\d{1,2})(?:年\s?|[./-])(\d{1,2})(?:月\s?|[./-])(\d{1,2})日?(?=\s|$)/iu;

/**
 * Rewrites a leading era date as year/month/day, or returns undefined when the text has none.
 * The year must be one the era has.
 */
export function eraDate(text: string): string | undefined {
	const m = WRITTEN.exec(text);
	if (!m) return undefined;
	const [all, name = '', y = '', month, day] = m;
	const index = ERAS.findIndex((e) => e.names.includes(name.toUpperCase()));
	const era = ERAS[index] as Era;
	const n = y === '元' ? 1 : Number(y);
	const year = era.year + n - 1;
	const next = ERAS[index - 1];
	if (n < 1 || (next && year > next.year)) return undefined;
	return `${year}/${month}/${day}${text.slice(all.length)}`;
}
