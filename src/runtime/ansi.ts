// Single-byte Windows ANSI conversions for Asc, Chr, StrConv and files.
import { bestFit } from './ansi-bestfit';
import { encodeUnit, highUnit } from './ansi-pages';
import type { AnsiCodePage } from './locale';
import { VbaRuntimeError } from './errors';

/** Windows-1252 bytes 0x80..0x9F; other bytes are Latin-1. */
const CP1252_HIGH = [
	0x20ac, 0x81, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039,
	0x0152, 0x8d, 0x017d, 0x8f, 0x90, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc,
	0x2122, 0x0161, 0x203a, 0x0153, 0x9d, 0x017e, 0x0178,
];

/** The character of an ANSI byte (Windows-1252 by default). */
export function ansiChar(code: number, page: AnsiCodePage = 1252): string {
	if (page === 1250 || page === 1251)
		return String.fromCharCode(code < 128 ? code : highUnit(page, code));
	if (page !== 1252) throw new VbaRuntimeError(5);
	if (code >= 0x80 && code <= 0x9f) return String.fromCharCode(CP1252_HIGH[code - 0x80] as number);
	return String.fromCharCode(code);
}

/**
 * The ANSI byte of a code unit, else the best fit for the selected code page
 * (on Windows-1252, "Σ" is 83, "S"), else 63 ("?").
 */
export function ansiCode(unit: number, page: AnsiCodePage = 1252): number {
	if (page === 1250 || page === 1251) return unit < 128 ? unit : encodeUnit(page, unit);
	if (page !== 1252) throw new VbaRuntimeError(5);
	if (unit < 0x80 || (unit >= 0xa0 && unit <= 0xff)) return unit;
	const index = CP1252_HIGH.indexOf(unit);
	return index >= 0 ? 0x80 + index : (bestFit(unit) ?? 63);
}

/** A string as it survives a round trip through the ANSI code page (StrConv's case modes). */
export function ansiRoundTrip(s: string, page: AnsiCodePage = 1252): string {
	let out = '';
	for (let i = 0; i < s.length; i++) out += ansiChar(ansiCode(s.charCodeAt(i), page), page);
	return out;
}
