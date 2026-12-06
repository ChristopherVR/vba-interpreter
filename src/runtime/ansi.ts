// Windows-1252, the ANSI code page of an en-US Office: Asc, Chr, StrConv's ANSI round trips.
import { bestFit } from './ansi-bestfit';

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

/**
 * The ANSI code Windows gives a code unit: its Windows-1252 code, else its best fit
 * ("Ā" is 65, "A"; "Σ" is 83, "S"), else 63 ("?").
 */
export function ansiCode(unit: number): number {
	if (unit < 0x80 || (unit >= 0xa0 && unit <= 0xff)) return unit;
	const index = CP1252_HIGH.indexOf(unit);
	return index >= 0 ? 0x80 + index : (bestFit(unit) ?? 63);
}

/** A string as it survives a round trip through the ANSI code page (StrConv's case modes). */
export function ansiRoundTrip(s: string): string {
	let out = '';
	for (let i = 0; i < s.length; i++) out += ansiChar(ansiCode(s.charCodeAt(i)));
	return out;
}
