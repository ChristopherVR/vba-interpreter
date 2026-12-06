// Lexing of Format strings: sections split on ";", quoted text ("...") and escaped characters
// (\x) become literals, and the format's kind (number, date or string) is decided from the
// placeholders it uses.

/** One character of a format section: `lit` characters were quoted or escaped. */
export interface FmtChar {
	readonly c: string;
	readonly lit: boolean;
}

/** Splits a format into its sections at the semicolons outside quotes and escapes. */
export function splitSections(fmt: string): string[] {
	const out: string[] = [];
	let start = 0;
	let quoted = false;
	for (let i = 0; i < fmt.length; i++) {
		const c = fmt[i];
		if (quoted) {
			if (c === '"') quoted = false;
		} else if (c === '"') quoted = true;
		else if (c === '\\') i++;
		else if (c === ';') {
			out.push(fmt.slice(start, i));
			start = i + 1;
		}
	}
	out.push(fmt.slice(start));
	return out;
}

/** The characters of one section, with quoted and escaped characters marked literal. */
export function lexSection(section: string): FmtChar[] {
	const out: FmtChar[] = [];
	for (let i = 0; i < section.length; i++) {
		const c = section[i] as string;
		if (c === '"') {
			const end = section.indexOf('"', i + 1);
			const stop = end < 0 ? section.length : end;
			for (let j = i + 1; j < stop; j++) out.push({ c: section[j] as string, lit: true });
			i = stop;
		} else if (c === '\\') {
			if (i + 1 < section.length) out.push({ c: section[i + 1] as string, lit: true });
			i++;
		} else out.push({ c, lit: false });
	}
	return out;
}

const DATE_LETTERS = new Set(['d', 'w', 'm', 'q', 'y', 'h', 'n', 's', 'c']);

/** The length of an AM/PM marker at `i` ("AM/PM", "A/P", "AMPM"), or 0. */
export function ampmAt(chars: readonly FmtChar[], i: number): number {
	for (const marker of ['am/pm', 'a/p', 'ampm']) {
		let ok = true;
		for (let k = 0; k < marker.length; k++) {
			const ch = chars[i + k];
			if (!ch || ch.lit || ch.c.toLowerCase() !== marker[k]) {
				ok = false;
				break;
			}
		}
		if (ok) return marker.length;
	}
	return 0;
}

/** True when `ttttt` (the long time) starts at `i`. */
export const isTtttt = (chars: readonly FmtChar[], i: number): boolean =>
	chars.length >= i + 5 && chars.slice(i, i + 5).every((x) => !x.lit && x.c.toLowerCase() === 't');

/** True when the section uses a date or time placeholder. */
export function hasDateToken(chars: readonly FmtChar[]): boolean {
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i] as FmtChar;
		if (ch.lit) continue;
		const lower = ch.c.toLowerCase();
		if (DATE_LETTERS.has(lower)) return true;
		if (lower === 't' && isTtttt(chars, i)) return true;
		if (ampmAt(chars, i) > 0) return true;
	}
	return false;
}

export type FormatKind = 'number' | 'date' | 'string';

/** Decides how a custom format reads its value. */
export function formatKind(sections: readonly (readonly FmtChar[])[]): FormatKind {
	const all = sections.flat().filter((ch) => !ch.lit);
	if (all.some((ch) => ch.c === '@' || ch.c === '&')) return 'string';
	if (sections.some(hasDateToken)) return 'date';
	if (all.some((ch) => '0#.%'.includes(ch.c))) return 'number';
	if (all.some((ch) => '<>!'.includes(ch.c))) return 'string';
	return 'number';
}
