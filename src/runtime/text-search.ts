// Searching text under a compare mode: InStr, InStrRev, Replace, Split and Filter, and the letters
// Like matches. Binary compare matches code units exactly. Text compare (observed in Office, see
// office-capture/expected/text.json) folds case one code unit at a time and reads ß, æ, œ and þ
// as the two letters they stand for, so InStr(1, "straße", "ss", vbTextCompare) is 5; unlike
// StrComp it keeps width, kana, accents and hyphens significant.
//
// A match may begin or end inside an expanded letter (InStr(1, "ß", "s", 1) is 1); Replace and
// Split only act on matches that cover whole source characters.
import { lowerUnit } from './text-case';
import { foldTurkic, type SearchMode } from './compare-mode';

/** The two letters a folded code unit stands for under text compare, if it is one of those. */
export function expansionOf(folded: number): string | undefined {
	switch (folded) {
		case 0xdf:
			return 'ss';
		case 0xe6:
			return 'ae';
		case 0x153:
			return 'oe';
		case 0xfe:
			return 'th';
		default:
			return undefined;
	}
}

/** A string prepared for searching: its folded letters and where each came from. */
export class SearchText {
	/** The folded letters. */
	readonly text: string;
	/** `starts[i]` is the letter index where source character `i` begins (`starts[n]` the end). */
	private readonly starts: Int32Array | undefined;
	/** `origin[k]` is the source character letter `k` belongs to. */
	private readonly origin: Int32Array | undefined;

	private constructor(text: string, starts?: Int32Array, origin?: Int32Array) {
		this.text = text;
		this.starts = starts;
		this.origin = origin;
	}

	/** Prepares `s` for the compare mode (binary keeps it as it is). */
	static of(s: string, compare: SearchMode): SearchText {
		if (compare === 'turkic') return SearchText.of(foldTurkic(s), 1);
		if (compare === 0) return new SearchText(s);
		let text = '';
		let expanded = false;
		const starts = new Int32Array(s.length + 1);
		for (let i = 0; i < s.length; i++) {
			starts[i] = text.length;
			const folded = lowerUnit(s.charCodeAt(i));
			const expansion = expansionOf(folded);
			if (expansion) expanded = true;
			text += expansion ?? String.fromCharCode(folded);
		}
		starts[s.length] = text.length;
		if (!expanded) return new SearchText(text);
		const origin = new Int32Array(text.length);
		for (let i = 0; i < s.length; i++)
			for (let k = starts[i] as number; k < (starts[i + 1] as number); k++) origin[k] = i;
		return new SearchText(text, starts, origin);
	}

	/** The source length (in code units). */
	get sourceLength(): number {
		return this.starts ? this.starts.length - 1 : this.text.length;
	}

	/** The letter index where source character `i` begins. */
	letterAt(i: number): number {
		return this.starts ? (this.starts[i] as number) : i;
	}

	/** The source character letter `k` belongs to. */
	sourceAt(k: number): number {
		return this.origin ? (this.origin[k] as number) : k;
	}

	private isBoundary(k: number): boolean {
		return !this.starts || k === this.text.length || this.letterAt(this.sourceAt(k)) === k;
	}

	/** The first match of `needle` at or after source index `from`: its source index, or -1. */
	indexOf(needle: SearchText, from: number): number {
		const k = this.text.indexOf(needle.text, this.letterAt(from));
		return k < 0 ? -1 : this.sourceAt(k);
	}

	/**
	 * The last match of `needle` that ends at or before source index `end` (exclusive): its source
	 * index, or -1.
	 */
	lastIndexOf(needle: SearchText, end: number): number {
		const last = this.letterAt(end) - needle.text.length;
		if (last < 0) return -1;
		const k = this.text.lastIndexOf(needle.text, last);
		return k < 0 ? -1 : this.sourceAt(k);
	}

	/**
	 * The first match at or after source index `from` that covers whole source characters, as a
	 * source range [start, end), or undefined.
	 */
	wholeMatch(needle: SearchText, from: number): { start: number; end: number } | undefined {
		let k = this.letterAt(from);
		for (;;) {
			k = this.text.indexOf(needle.text, k);
			if (k < 0) return undefined;
			const e = k + needle.text.length;
			if (this.isBoundary(k) && this.isBoundary(e)) {
				return {
					start: this.sourceAt(k),
					end: e === this.text.length ? this.sourceLength : this.sourceAt(e),
				};
			}
			k++;
		}
	}

	/** True when `needle` occurs anywhere. */
	includes(needle: SearchText): boolean {
		return this.text.includes(needle.text);
	}
}
