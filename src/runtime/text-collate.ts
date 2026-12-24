// Option Compare Text ordering and equality: StrComp with vbTextCompare, the relational operators
// under Option Compare Text, and Collection keys. These follow what Office does on Windows, as
// observed through COM (office-capture/expected/text.json), not any one collation library:
//
// - case and width are ignored ("A" = "a" = U+FF21), katakana equals hiragana, and compatibility
//   ligatures and superscripts equal their letters (U+FB01 = "fi", U+00B2 = "2");
// - ß, ẞ, æ, œ and þ equal "ss", "ss", "ae", "oe" and "th";
// - accents matter, but less than letters: "e" < "é" < "f", and they are compared left to right;
// - hyphens, dashes and the apostrophe are ignored except to break a tie ("coop" < "co-op",
//   "coq" > "co-op"); NUL and the soft hyphen are ignored entirely;
// - other punctuation and symbols sort before digits, and digits before letters.
//
// The rules are locale-independent: Office's own ordering for scripts beyond these observations is
// approximated by code point within each class.
import { lowerUnit } from './text-case';

/** A string's comparison key: three levels, compared in order. */
export interface CollationKey {
	/** Primary units (folded letters, digits and symbols). */
	readonly primary: string;
	/** Combining marks per primary position: the accents. */
	readonly marks: readonly string[];
	/** The ignored hyphens and apostrophes as [position, unit] pairs: the tie-break. */
	readonly special: readonly (readonly [number, number])[];
}

const EXPAND: Readonly<Record<number, string>> = {
	0xdf: 'ss',
	0x1e9e: 'ss',
	0xe6: 'ae',
	0x153: 'oe',
	0xfe: 'th',
};

const isIgnorable = (u: number): boolean =>
	u === 0 || u === 0xad || (u >= 0x200b && u <= 0x200d) || u === 0x2060 || u === 0xfeff;

/** Hyphens, dashes and the apostrophe: ignored except as the last tie-break. */
const isSpecial = (u: number): boolean =>
	u === 0x27 ||
	u === 0x2d ||
	(u >= 0x2010 && u <= 0x2015) ||
	u === 0x2212 ||
	u === 0xfe58 ||
	u === 0xfe63;

const isMark = (u: number): boolean =>
	(u >= 0x300 && u <= 0x36f) ||
	(u >= 0x1ab0 && u <= 0x1aff) ||
	(u >= 0x1dc0 && u <= 0x1dff) ||
	(u >= 0x20d0 && u <= 0x20ff) ||
	(u >= 0xfe20 && u <= 0xfe2f) ||
	u === 0x3099 ||
	u === 0x309a;

/** Characters compared by their compatibility form: width forms, ligatures, digraphs, super/subscripts. */
const isCompat = (u: number): boolean =>
	(u >= 0xff00 && u <= 0xffef) ||
	(u >= 0xfb00 && u <= 0xfb06) ||
	u === 0x132 ||
	u === 0x133 ||
	(u >= 0x1c4 && u <= 0x1cc) ||
	(u >= 0x1f1 && u <= 0x1f3) ||
	u === 0xb2 ||
	u === 0xb3 ||
	u === 0xb9 ||
	(u >= 0x2070 && u <= 0x209f);

/** Katakana to hiragana. */
const kana = (u: number): number =>
	(u >= 0x30a1 && u <= 0x30f6) || u === 0x30fd || u === 0x30fe ? u - 0x60 : u;

function prepare(s: string): string {
	let out = '';
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		out += isCompat(u) ? String.fromCharCode(u).normalize('NFKC') : s[i];
	}
	return out.normalize('NFD');
}

/** The comparison key of a string under Option Compare Text. */
export function collationKey(s: string): CollationKey {
	let primary = '';
	const marks: string[] = [];
	const special: [number, number][] = [];
	const text = isPlainAscii(s) ? s : prepare(s);
	for (let i = 0; i < text.length; i++) {
		const u = text.charCodeAt(i);
		if (isIgnorable(u)) continue;
		if (isSpecial(u)) {
			special.push([primary.length, u]);
			continue;
		}
		if (isMark(u)) {
			if (primary.length > 0)
				marks[primary.length - 1] = (marks[primary.length - 1] ?? '') + text[i];
			continue;
		}
		const folded = kana(lowerUnit(u));
		const expansion = EXPAND[folded];
		primary += expansion ?? String.fromCharCode(folded);
	}
	return { primary, marks, special };
}

function isPlainAscii(s: string): boolean {
	for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) >= 0x80) return false;
	return true;
}

/** ASCII without the units a key leaves out or keeps apart: only its case is folded. */
function isPlainText(s: string): boolean {
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		if (u >= 0x80 || isIgnorable(u) || isSpecial(u)) return false;
	}
	return true;
}

const LETTER = /\p{L}/u;
const DIGIT = /\p{Nd}/u;

/** 0 punctuation and symbols, 1 digits, 2 letters (and anything else). */
function weightClass(u: number): number {
	if (u < 0x80) {
		if (u >= 0x30 && u <= 0x39) return 1;
		return (u >= 0x61 && u <= 0x7a) || (u >= 0x41 && u <= 0x5a) ? 2 : 0;
	}
	if (u >= 0xd800 && u <= 0xdfff) return 2;
	const ch = String.fromCharCode(u);
	if (LETTER.test(ch)) return 2;
	return DIGIT.test(ch) ? 1 : 0;
}

const sign = (x: number): -1 | 0 | 1 => (x < 0 ? -1 : x > 0 ? 1 : 0);

function comparePrimary(a: string, b: string): -1 | 0 | 1 {
	const n = Math.min(a.length, b.length);
	for (let i = 0; i < n; i++) {
		const x = a.charCodeAt(i);
		const y = b.charCodeAt(i);
		if (x === y) continue;
		const cx = weightClass(x);
		const cy = weightClass(y);
		return sign(cx !== cy ? cx - cy : x - y);
	}
	return sign(a.length - b.length);
}

function compareMarks(a: readonly string[], b: readonly string[], length: number): -1 | 0 | 1 {
	for (let i = 0; i < length; i++) {
		const x = a[i] ?? '';
		const y = b[i] ?? '';
		if (x !== y) return x < y ? -1 : 1;
	}
	return 0;
}

function compareSpecial(a: CollationKey['special'], b: CollationKey['special']): -1 | 0 | 1 {
	const n = Math.min(a.length, b.length);
	for (let i = 0; i < n; i++) {
		const [pa, wa] = a[i] as readonly [number, number];
		const [pb, wb] = b[i] as readonly [number, number];
		// An earlier hyphen sorts later ("co-op" > "coo-p").
		if (pa !== pb) return pa < pb ? 1 : -1;
		if (wa !== wb) return wa < wb ? -1 : 1;
	}
	return sign(a.length - b.length);
}

/** Compares two keys: -1, 0 or 1. */
export function compareKeys(a: CollationKey, b: CollationKey): -1 | 0 | 1 {
	return (
		comparePrimary(a.primary, b.primary) ||
		compareMarks(a.marks, b.marks, a.primary.length) ||
		compareSpecial(a.special, b.special)
	);
}

/** Compares two strings under Option Compare Text: -1, 0 or 1. */
export function textCompare(a: string, b: string): -1 | 0 | 1 {
	if (a === b) return 0;
	return compareKeys(collationKey(a), collationKey(b));
}

/** A string equal for exactly the strings `textCompare` finds equal (Collection keys). */
export function textKey(s: string): string {
	if (isPlainText(s)) return `${s.toLowerCase()}\u0000\u0000`;
	const k = collationKey(s);
	let out = k.primary;
	out += '\u0000';
	k.marks.forEach((m, i) => {
		if (m) out += `${i}:${m};`;
	});
	out += '\u0000';
	for (const [p, w] of k.special) out += `${p}:${w};`;
	return out;
}
