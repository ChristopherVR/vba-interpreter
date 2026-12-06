// Case mapping as VBA does it (UCase, LCase, StrConv, Format's < and >, and the case folding of
// Option Compare Text): one UTF-16 code unit at a time, never changing a string's length.
//
// Observed in Office through COM (office-capture/expected/text.json): a character changes only
// when it has a one-to-one mapping in the Windows casing table, so UCase("ß") stays "ß",
// LCase(ChrW(304)) stays U+0130, and characters whose mapping does not round-trip keep their case
// (µ, ı, ſ, ς, the titlecase digraphs, the Kelvin and Ohm signs). Scripts cased only in newer
// Unicode versions (Cherokee small letters, Georgian Mtavruli) are not mapped either. The Greek
// letters with iota subscript take their single-unit capital forms (U+1F80 -> U+1F88).

/** Code units whose one-to-one case partner appeared after the casing table Office uses. */
function newerCasing(unit: number): boolean {
	return (
		(unit >= 0x13a0 && unit <= 0x13ff) ||
		(unit >= 0xab70 && unit <= 0xabbf) ||
		(unit >= 0x1c90 && unit <= 0x1cbf)
	);
}

/** Greek letters with ypogegrammeni: lower -> upper (the reverse is derived). */
const IOTA_UPPER = new Map<number, number>();
for (const base of [0x1f80, 0x1f90, 0x1fa0])
	for (let k = 0; k < 8; k++) IOTA_UPPER.set(base + k, base + k + 8);
IOTA_UPPER.set(0x1fb3, 0x1fbc);
IOTA_UPPER.set(0x1fc3, 0x1fcc);
IOTA_UPPER.set(0x1ff3, 0x1ffc);
const IOTA_LOWER = new Map<number, number>([...IOTA_UPPER].map(([lo, up]) => [up, lo]));

const upperCache = new Uint16Array(0x10000);
const lowerCache = new Uint16Array(0x10000);
const known = new Uint8Array(0x10000);

function compute(unit: number): void {
	const ch = String.fromCharCode(unit);
	let upper = unit;
	let lower = unit;
	if (unit < 0xd800 || unit > 0xdfff) {
		const iotaUp = IOTA_UPPER.get(unit);
		const iotaLow = IOTA_LOWER.get(unit);
		if (iotaUp !== undefined) upper = iotaUp;
		else {
			const u = ch.toUpperCase();
			if (u.length === 1 && u.toLowerCase() === ch) upper = u.charCodeAt(0);
		}
		if (iotaLow !== undefined) lower = iotaLow;
		else {
			const l = ch.toLowerCase();
			if (l.length === 1 && l.toUpperCase() === ch) lower = l.charCodeAt(0);
		}
		if (newerCasing(unit) || newerCasing(upper)) upper = unit;
		if (newerCasing(unit) || newerCasing(lower)) lower = unit;
	}
	upperCache[unit] = upper;
	lowerCache[unit] = lower;
	known[unit] = 1;
}

/** The upper-case partner of one code unit (itself when it has none). */
export function upperUnit(unit: number): number {
	if (unit < 0x80) return unit >= 0x61 && unit <= 0x7a ? unit - 32 : unit;
	if (!known[unit]) compute(unit);
	return upperCache[unit] as number;
}

/** The lower-case partner of one code unit (itself when it has none). */
export function lowerUnit(unit: number): number {
	if (unit < 0x80) return unit >= 0x41 && unit <= 0x5a ? unit + 32 : unit;
	if (!known[unit]) compute(unit);
	return lowerCache[unit] as number;
}

function mapUnits(s: string, map: (unit: number) => number): string {
	let out = '';
	let run = 0;
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		const m = map(u);
		if (m !== u) {
			out += s.slice(run, i) + String.fromCharCode(m);
			run = i + 1;
		}
	}
	return run === 0 ? s : out + s.slice(run);
}

/** `UCase`: the same length, one code unit at a time. */
export const toUpper = (s: string): string => mapUnits(s, upperUnit);

/** `LCase`: the same length, one code unit at a time. */
export const toLower = (s: string): string => mapUnits(s, lowerUnit);

/** Word-break characters of StrConv's vbProperCase. */
const isWordBreak = (unit: number): boolean =>
	unit === 0 ||
	unit === 0x20 ||
	unit === 0x09 ||
	unit === 0x0a ||
	unit === 0x0d ||
	unit === 0x0b ||
	unit === 0x0c;

/** `StrConv(s, vbProperCase)`: the first letter of each word upper case, the rest lower case. */
export function toProper(s: string): string {
	let out = '';
	let start = true;
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		out += String.fromCharCode(start ? upperUnit(u) : lowerUnit(u));
		start = isWordBreak(u);
	}
	return out;
}
