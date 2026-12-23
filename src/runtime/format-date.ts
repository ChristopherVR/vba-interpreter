// Custom date and time formats: c d dd ddd dddd ddddd dddddd w ww m mm mmm mmmm q y yy yyyy
// h hh n nn s ss ttttt AM/PM am/pm A/P a/p AMPM, with "/" and ":" taken from the regional
// settings, and in Japanese g gg ggg e ee (eras.ts). "m" and "mm" right after an hour are minutes.
import { checkDate, dateParts, serialDay, splitSerial } from './date-serial';
import { eraOf, hasEras, hasLocalNames } from './eras';
import { ampmAt, isTtttt, lexSection, type FmtChar } from './format-tokens';
import { EN_US, type VbaLocale } from './locale';
import { checkStringLength, type VbaLimits } from './limits';
import { weekdayOf, weekOfYear } from './week';

const pad = (n: number, width = 2): string => n.toString().padStart(width, '0');

type DateTok =
	| { k: 'lit'; s: string }
	| { k: 'tok'; t: string }
	| { k: 'sep'; c: string }
	| { k: 'ampm'; text: string };

const RUNS: Readonly<Record<string, readonly number[]>> = {
	d: [6, 5, 4, 3, 2, 1],
	m: [4, 3, 2, 1],
	y: [4, 2, 1],
	h: [2, 1],
	n: [2, 1],
	s: [2, 1],
	w: [2, 1],
	q: [1],
	c: [1],
};

const LOCAL_RUNS: typeof RUNS = { ...RUNS, a: [4, 3], o: [4] };
const ERA_RUNS: typeof RUNS = { ...LOCAL_RUNS, g: [3, 2, 1], e: [2, 1] };

function tokenize(chars: readonly FmtChar[], loc: VbaLocale): DateTok[] {
	const runs = hasEras(loc) ? ERA_RUNS : hasLocalNames(loc) ? LOCAL_RUNS : RUNS;
	const out: DateTok[] = [];
	for (let i = 0; i < chars.length;) {
		const ch = chars[i] as FmtChar;
		if (ch.lit) {
			out.push({ k: 'lit', s: ch.c });
			i++;
			continue;
		}
		const marker = ampmAt(chars, i);
		if (marker > 0) {
			out.push({
				k: 'ampm',
				text: chars
					.slice(i, i + marker)
					.map((x) => x.c)
					.join(''),
			});
			i += marker;
			continue;
		}
		if (ch.c === '/' || ch.c === ':') {
			out.push({ k: 'sep', c: ch.c });
			i++;
			continue;
		}
		const lower = ch.c.toLowerCase();
		if (lower === 't' && isTtttt(chars, i)) {
			out.push({ k: 'tok', t: 'ttttt' });
			i += 5;
			continue;
		}
		const lengths = runs[lower];
		if (lengths) {
			let run = 0;
			const max = lengths[0] as number;
			while (run < max && !chars[i + run]?.lit && chars[i + run]?.c.toLowerCase() === lower) run++;
			const len = lengths.find((l) => l <= run);
			if (len === undefined) {
				out.push({ k: 'lit', s: ch.c });
				i++;
				continue;
			}
			out.push({ k: 'tok', t: lower.repeat(len) });
			i += len;
			continue;
		}
		out.push({ k: 'lit', s: ch.c });
		i++;
	}
	return out;
}

export interface DateFormatOptions {
	readonly firstDay: number;
	readonly firstWeek: number;
	/** Keep "/" and ":" as written (regional patterns already hold their separators). */
	readonly rawSep?: boolean;
	/** Checked as the text grows, so a format repeating long tokens stops early (error 14). */
	readonly limits?: VbaLimits;
}

/** Formats a serial date with one custom date section. */
export function renderDate(
	serial: number,
	section: string,
	loc: VbaLocale,
	opts: DateFormatOptions,
): string {
	const toks = tokenize(lexSection(section), loc);
	const firstAmpm = toks.findIndex((t) => t.k === 'ampm');
	const secondAmpm =
		firstAmpm < 0 ? -1 : toks.findIndex((t, idx) => idx > firstAmpm && t.k === 'ampm');
	let lastHourBeforeAmpm = -1;
	if (firstAmpm >= 0) {
		for (let idx = firstAmpm - 1; idx >= 0; idx--) {
			const tok = toks[idx] as DateTok;
			if (tok.k === 'tok' && tok.t[0] === 'h') {
				lastHourBeforeAmpm = idx;
				break;
			}
		}
	}
	const p = dateParts(checkDate(serial), loc);
	// A regional pattern (rawSep) always uses the regional names.
	const names = !opts.rawSep && hasLocalNames(loc) ? EN_US : loc;
	let out = '';
	let afterHour = false;
	for (let idx = 0; idx < toks.length; idx++) {
		const tok = toks[idx] as DateTok;
		if (tok.k === 'lit') {
			out += tok.s;
			checkStringLength(out.length, opts.limits);
			continue;
		}
		if (tok.k === 'sep') {
			out += opts.rawSep ? tok.c : tok.c === '/' ? loc.dateSep : loc.timeSep;
			continue;
		}
		if (tok.k === 'ampm') {
			out += opts.rawSep ? (p.hour < 12 ? loc.am : loc.pm) : ampmText(tok.text, p.hour, loc);
			continue;
		}
		const t = tok.t;
		switch (t[0]) {
			case 'c':
				out += generalDate(serial, loc);
				break;
			case 'd':
				out += dayToken(t, serial, p, loc, names);
				break;
			case 'w':
				out +=
					t === 'w'
						? String(weekdayOf(serial, opts.firstDay, loc))
						: String(weekOfYear(splitSerial(serial).day, opts.firstDay, opts.firstWeek, true, loc));
				break;
			case 'm':
				if (afterHour && t.length <= 2) out += t.length === 2 ? pad(p.minute) : String(p.minute);
				else
					out +=
						[
							String(p.month),
							pad(p.month),
							names.monthAbbr[p.month - 1],
							names.monthNames[p.month - 1],
						][t.length - 1] ?? '';
				break;
			case 'q':
				out += String(Math.floor((p.month - 1) / 3) + 1);
				break;
			case 'y':
				out +=
					t === 'y'
						? String(dayOfYear(serial, p.year, loc))
						: t === 'yy'
							? pad(p.year % 100)
							: pad(p.year, 4);
				break;
			case 'a':
				out += (t === 'aaa' ? loc.dayAbbr : loc.dayNames)[p.weekday - 1] ?? '';
				break;
			case 'o':
				out += loc.monthNames[p.month - 1] ?? '';
				break;
			case 'g':
				out += eraOf(p.year, p.month, p.day)?.names[3 - t.length] ?? '';
				break;
			case 'e': {
				const year = eraOf(p.year, p.month, p.day)?.year ?? p.year;
				out += t === 'ee' ? pad(year) : String(year);
				break;
			}
			case 'h': {
				const twelve =
					firstAmpm >= 0 &&
					(idx === lastHourBeforeAmpm || (idx > firstAmpm && secondAmpm < 0));
				const h = twelve ? p.hour % 12 || 12 : p.hour;
				out += t === 'hh' ? pad(h) : String(h);
				break;
			}
			case 'n':
				out += t === 'nn' ? pad(p.minute) : String(p.minute);
				break;
			case 's':
				out += t === 'ss' ? pad(p.second) : String(p.second);
				break;
			default:
				out += longTime(serial, loc);
		}
		if (t[0] === 'h') afterHour = true;
		else if ('dwmqynsgeao'.includes(t[0] as string)) afterHour = false;
		checkStringLength(out.length, opts.limits);
	}
	checkStringLength(out.length, opts.limits);
	return out;
}

function ampmText(marker: string, hour: number, loc: VbaLocale): string {
	const pm = hour >= 12;
	const lower = marker.toLowerCase();
	if (lower === 'ampm') return pm ? loc.pm : loc.am;
	if (lower === 'a/p') {
		const letter = pm ? marker[2] : marker[0];
		return letter ?? '';
	}
	const text = pm ? marker.slice(3) : marker.slice(0, 2);
	return text;
}

function dayOfYear(serial: number, year: number, loc: VbaLocale): number {
	return splitSerial(serial).day - serialDay(year, 1, 1, loc) + 1;
}

function dayToken(
	t: string,
	serial: number,
	p: ReturnType<typeof dateParts>,
	loc: VbaLocale,
	names: VbaLocale,
): string {
	switch (t.length) {
		case 1:
			return String(p.day);
		case 2:
			return pad(p.day);
		case 3:
			return names.dayAbbr[p.weekday - 1] ?? '';
		case 4:
			return names.dayNames[p.weekday - 1] ?? '';
		case 5:
			return shortDate(serial, loc);
		default:
			return longDate(serial, loc);
	}
}

export const shortDate = (serial: number, loc: VbaLocale): string =>
	renderPattern(serial, loc.shortDate, loc);
export const longDate = (serial: number, loc: VbaLocale): string =>
	renderPattern(serial, loc.longDate, loc);
export const longTime = (serial: number, loc: VbaLocale): string =>
	renderPattern(serial, loc.longTime, loc);

/** Renders a regional pattern, whose "/" and ":" are already the regional separators. */
export const renderPattern = (serial: number, pattern: string, loc: VbaLocale): string =>
	renderDate(serial, pattern, loc, { firstDay: 1, firstWeek: 1, rawSep: true });

/** `c` and General Date: the date, the time, or both, as CStr shows a Date. */
export function generalDate(serial: number, loc: VbaLocale): string {
	const { day, seconds } = splitSerial(serial);
	if (day === 0) return longTime(serial, loc);
	if (seconds === 0) return shortDate(serial, loc);
	return `${shortDate(serial, loc)} ${longTime(serial, loc)}`;
}
