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
const ERA_LETTERS = new Set([...DATE_LETTERS, 'g', 'e']);

/** The locale's own date symbols: eras (`g`, `e`) and localized names (`aaa`, `aaaa`, `oooo`). */
export interface LocalSymbols {
	readonly eras: boolean;
	readonly names: boolean;
}
const NO_SYMBOLS: LocalSymbols = { eras: false, names: false };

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

/** The length of the date or time placeholder at `i` (a letter, `ttttt` or an AM/PM marker), or 0. */
function dateTokenAt(chars: readonly FmtChar[], i: number, local: LocalSymbols): number {
	const ch = chars[i] as FmtChar;
	if (ch.lit) return 0;
	const lower = ch.c.toLowerCase();
	if ((local.eras ? ERA_LETTERS : DATE_LETTERS).has(lower)) return 1;
	if (lower === 't' && isTtttt(chars, i)) return 5;
	const marker = ampmAt(chars, i);
	if (marker || !local.names) return marker;
	const run = (n: number) =>
		chars.length >= i + n &&
		chars.slice(i, i + n).every((x) => !x.lit && x.c.toLowerCase() === lower);
	return (lower === 'a' && run(3)) || (lower === 'o' && run(4)) ? 1 : 0;
}

/** True when the section uses a date or time placeholder. */
export function hasDateToken(chars: readonly FmtChar[], local: LocalSymbols = NO_SYMBOLS): boolean {
	for (let i = 0; i < chars.length; i++) if (dateTokenAt(chars, i, local) > 0) return true;
	return false;
}

/**
 * What the first placeholder of a section makes it: a digit placeholder before any date one makes
 * a number section ("0 m" is "5 m"), a date placeholder before any digit one a date section
 * ("abc 0" shows the general date of the value, then "0"); undefined when it has neither.
 */
function leadingKind(
	chars: readonly FmtChar[],
	local: LocalSymbols,
): 'number' | 'date' | undefined {
	for (let i = 0; i < chars.length; i++) {
		const ch = chars[i] as FmtChar;
		if (ch.lit) continue;
		if ('0#'.includes(ch.c)) return 'number';
		if (dateTokenAt(chars, i, local) > 0) return 'date';
	}
	return undefined;
}

export type FormatKind = 'number' | 'date' | 'string';

/**
 * Decides how a custom format reads its value. The first section that has a placeholder decides
 * for all of them, by its first placeholder: Format(-3.5, "0.0;neg 0.0") is "neg 3.5", the "n"
 * being literal text in a number format. `local`: which regional date symbols count.
 */
export function formatKind(
	sections: readonly (readonly FmtChar[])[],
	local: LocalSymbols = NO_SYMBOLS,
): FormatKind {
	const all = sections.flat().filter((ch) => !ch.lit);
	if (all.some((ch) => ch.c === '@' || ch.c === '&')) return 'string';
	for (const section of sections) {
		const kind = leadingKind(section, local);
		if (kind) return kind;
	}
	if (all.some((ch) => '0#.%'.includes(ch.c))) return 'number';
	if (all.some((ch) => '<>!'.includes(ch.c))) return 'string';
	return 'number';
}
