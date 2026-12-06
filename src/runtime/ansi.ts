// Windows-1252, the ANSI code page of an en-US Office: Asc, Chr, StrConv's ANSI round trips.
/** Windows-1252 bytes 0x80..0x9F; other bytes are Latin-1. */
const CP1252_HIGH = [
	0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
	0x0152, 0x8d, 0x017d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc,
	0x2122, 0x0161, 0x203a, 0x0153, 0x9d, 0x017e, 0x0178,
];

/** The character of an ANSI (Windows-1252) code. */
export function ansiChar(code: number): string {
	if (code >= 0x80 && code <= 0x9f) return String.fromCharCode(CP1252_HIGH[code - 0x80] as number);
	return String.fromCharCode(code);
}

/** The ANSI (Windows-1252) code of a character, or 63 ("?") when it has none. */
export function ansiCode(unit: number): number {
	if (unit < 0x80 || (unit >= 0xa0 && unit <= 0xff)) return unit;
	const index = CP1252_HIGH.indexOf(unit);
	return index >= 0 ? 0x80 + index : 63;
}

/**
 * A string as it survives a round trip through the ANSI code page: a character Windows-1252 lacks
 * becomes its unaccented base letter when that exists there ("Ā" to "A"), else "?". Office's own
 * best-fit table also maps some Greek letters (StrConv("Σ", vbLowerCase) is "s"); those read as
 * "?" here.
 */
export function ansiRoundTrip(s: string): string {
	let out = '';
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		if (u === 63 || ansiCode(u) !== 63) {
			out += s[i];
			continue;
		}
		const base = String.fromCharCode(u).normalize('NFD').charCodeAt(0);
		out += base !== u && ansiCode(base) !== 63 ? String.fromCharCode(base) : '?';
	}
	return out;
}
