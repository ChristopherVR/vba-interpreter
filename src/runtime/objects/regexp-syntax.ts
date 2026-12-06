// The pattern syntax of VBScript.RegExp, parsed into a tree. The grammar is ECMAScript 3's with
// VBScript's own readings, as Excel shows them (conformance cases regexp_syntax, regexp_escapes):
//
// - errors: 5017 for (?< (lookbehind, named groups), (?i), (?#...), (?>...), a stray ")", a {n,m}
//   with n > m and a trailing "\"; 5018 for a quantifier with nothing to repeat (also after ^, $,
//   \b, \B or another quantifier); 5019 for a "[" without "]"; 5020 for a "(" without ")"; 5021 for
//   a range whose ends are reversed or a class escape ([a-\d]);
// - "]" first in a class is a literal ("[]a]"), so "[]" and "[^]" lack their "]";
// - "{" that does not start a valid {n}, {n,} or {n,m} is a literal, as are "}" and "]";
// - "\" before any other character is that character (\k, \p, \A, \Z, \Q, \e, ...), \x and \u
//   without their hex digits are "x" and "u";
// - "\N": three octal digits up to \377 are a character; else the one or two digits that name a
//   group already opened are a back reference ("(a)\10" is \1 then "0"); else an octal escape (up
//   to two digits) or the digit itself (8, 9). In a class every digit escape is octal.
//
// A "\c" not followed by a letter is refused: what it matches could not be determined.
import { VbaRuntimeError, notSupported } from '../errors';
import { CLASS_ESCAPES, rangeSet, type Range } from './regexp-charset';

/** A parsed pattern. Sets hold their code unit ranges (sorted, merged) and whether they negate. */
export type ReNode =
	| { readonly kind: 'char'; readonly unit: number }
	| { readonly kind: 'set'; readonly ranges: readonly Range[]; readonly negated: boolean }
	| { readonly kind: 'assert'; readonly what: '^' | '$' | 'b' | 'B' }
	| { readonly kind: 'look'; readonly negated: boolean; readonly body: ReNode }
	| { readonly kind: 'group'; readonly index: number; readonly body: ReNode }
	| { readonly kind: 'nc'; readonly body: ReNode }
	| { readonly kind: 'backref'; readonly index: number }
	| { readonly kind: 'seq'; readonly items: readonly ReNode[] }
	| { readonly kind: 'alt'; readonly options: readonly ReNode[] }
	| {
			readonly kind: 'repeat';
			readonly min: number;
			readonly max: number;
			readonly lazy: boolean;
			readonly body: ReNode;
	  };

/** A parsed pattern and its number of capture groups. */
export interface ParsedPattern {
	readonly root: ReNode;
	readonly groups: number;
}

const fail = (n: number): never => {
	throw new VbaRuntimeError(n);
};

const MAX_COUNT = 0x7fffffff;
const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
const isOctal = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '7';
const isHex = (s: string): boolean => /^[0-9A-Fa-f]+$/.test(s);
const isLetter = (c: string | undefined): boolean => c !== undefined && /^[A-Za-z]$/.test(c);
const SIMPLE: Readonly<Record<string, number>> = { f: 12, n: 10, r: 13, t: 9, v: 11 };

/** One class item: a code unit, or a set of ranges (\d, \w, \s and their negations). */
type ClassAtom = number | readonly Range[];

class Parser {
	private pos = 0;
	private groups = 0;

	constructor(private readonly src: string) {}

	parse(): ParsedPattern {
		const root = this.disjunction();
		if (this.pos < this.src.length) fail(5017);
		return { root, groups: this.groups };
	}

	private peek(offset = 0): string | undefined {
		return this.src[this.pos + offset];
	}

	private disjunction(): ReNode {
		const options = [this.alternative()];
		while (this.peek() === '|') {
			this.pos++;
			options.push(this.alternative());
		}
		return options.length === 1 ? (options[0] as ReNode) : { kind: 'alt', options };
	}

	private alternative(): ReNode {
		const items: ReNode[] = [];
		for (let c = this.peek(); c !== undefined && c !== '|' && c !== ')'; c = this.peek())
			items.push(this.term());
		return items.length === 1 ? (items[0] as ReNode) : { kind: 'seq', items };
	}

	private term(): ReNode {
		const c = this.peek() as string;
		const assertion = this.assertion(c);
		if (assertion) {
			if (this.quantifierAhead()) fail(5018);
			return assertion;
		}
		if (c === '*' || c === '+' || c === '?' || this.braceAt(this.pos)) fail(5018);
		const atom = this.atom(c);
		return this.quantified(atom);
	}

	private assertion(c: string): ReNode | undefined {
		if (c === '^' || c === '$') {
			this.pos++;
			return { kind: 'assert', what: c };
		}
		const next = this.peek(1);
		if (c === '\\' && (next === 'b' || next === 'B')) {
			this.pos += 2;
			return { kind: 'assert', what: next };
		}
		return undefined;
	}

	/** A {n}, {n,} or {n,m} at `at`, or undefined when the brace there is a literal. */
	private braceAt(at: number): { min: number; max: number; end: number } | undefined {
		const m = /^\{(\d+)(,(\d*))?\}/.exec(this.src.slice(at, at + 64));
		if (!m) return undefined;
		const count = (s: string): number => Math.min(Number(s), MAX_COUNT);
		const min = count(m[1] as string);
		const max = m[2] === undefined ? min : m[3] === '' ? Infinity : count(m[3] as string);
		return { min, max, end: at + m[0].length };
	}

	private quantifierAhead(): boolean {
		const c = this.peek();
		return c === '*' || c === '+' || c === '?' || this.braceAt(this.pos) !== undefined;
	}

	private quantified(body: ReNode): ReNode {
		const c = this.peek();
		let min: number;
		let max: number;
		const brace = this.braceAt(this.pos);
		if (c === '*' || c === '+' || c === '?') {
			min = c === '+' ? 1 : 0;
			max = c === '?' ? 1 : Infinity;
			this.pos++;
		} else if (brace) {
			if (brace.min > brace.max) fail(5017);
			({ min, max } = brace);
			this.pos = brace.end;
		} else return body;
		const lazy = this.peek() === '?';
		if (lazy) this.pos++;
		if (this.quantifierAhead()) fail(5018);
		return { kind: 'repeat', min, max, lazy, body };
	}

	private atom(c: string): ReNode {
		switch (c) {
			case '(':
				return this.group();
			case ')':
				return fail(5017);
			case '[':
				return this.charClass();
			case '.':
				this.pos++;
				return { kind: 'set', ranges: [[10, 10]], negated: true };
			case '\\':
				this.pos++;
				return this.atomEscape();
			default:
				this.pos++;
				return { kind: 'char', unit: c.charCodeAt(0) };
		}
	}

	private group(): ReNode {
		this.pos++;
		let open: 'capture' | 'nc' | 'ahead' | 'not' = 'capture';
		if (this.peek() === '?') {
			const k = this.peek(1);
			if (k === ':') open = 'nc';
			else if (k === '=') open = 'ahead';
			else if (k === '!') open = 'not';
			else fail(5017);
			this.pos += 2;
		}
		const index = open === 'capture' ? ++this.groups : 0;
		const body = this.disjunction();
		if (this.peek() !== ')') fail(5020);
		this.pos++;
		if (open === 'capture') return { kind: 'group', index, body };
		if (open === 'nc') return { kind: 'nc', body };
		return { kind: 'look', negated: open === 'not', body };
	}

	/** After "\" outside a class. */
	private atomEscape(): ReNode {
		const c = this.peek();
		if (c === undefined) return fail(5017);
		const set = CLASS_ESCAPES[c];
		if (set) {
			this.pos++;
			return { kind: 'set', ranges: set, negated: false };
		}
		if (isDigit(c) && c !== '0') return this.decimalEscape();
		return { kind: 'char', unit: this.characterEscape(false) };
	}

	/** \1 to \9...: an octal character, a back reference or a digit (see the module comment). */
	private decimalEscape(): ReNode {
		const s = this.src;
		const p = this.pos;
		const d1 = s.charCodeAt(p) - 48;
		if (d1 <= 3 && isOctal(s[p + 1]) && isOctal(s[p + 2])) {
			this.pos += 3;
			return { kind: 'char', unit: parseInt(s.slice(p, p + 3), 8) };
		}
		if (isDigit(s[p + 1])) {
			const two = d1 * 10 + (s.charCodeAt(p + 1) - 48);
			if (two <= this.groups) {
				this.pos += 2;
				return { kind: 'backref', index: two };
			}
		}
		if (d1 <= this.groups) {
			this.pos++;
			return { kind: 'backref', index: d1 };
		}
		return { kind: 'char', unit: this.characterEscape(false) };
	}

	/** A character escape at the position after "\": the code unit it stands for. */
	private characterEscape(inClass: boolean): number {
		const s = this.src;
		const c = s[this.pos] as string;
		this.pos++;
		if (c in SIMPLE) return SIMPLE[c] as number;
		if (inClass && c === 'b') return 8;
		if (c === 'x' || c === 'u') {
			const n = c === 'x' ? 2 : 4;
			const digits = s.slice(this.pos, this.pos + n);
			if (digits.length === n && isHex(digits)) {
				this.pos += n;
				return parseInt(digits, 16);
			}
			return c.charCodeAt(0);
		}
		if (c === 'c') {
			const letter = s[this.pos];
			if (!isLetter(letter)) notSupported('The RegExp escape \\c without a letter after it');
			this.pos++;
			return (letter as string).charCodeAt(0) & 31;
		}
		if (isOctal(c)) {
			// A legacy octal escape: up to three digits, at most \377.
			let digits = c;
			if (isOctal(s[this.pos])) {
				digits += s[this.pos++];
				if (c <= '3' && isOctal(s[this.pos])) digits += s[this.pos++];
			}
			return parseInt(digits, 8);
		}
		return c.charCodeAt(0);
	}

	private charClass(): ReNode {
		this.pos++;
		const negated = this.peek() === '^';
		if (negated) this.pos++;
		const parts: Range[] = [];
		const add = (a: ClassAtom): void => {
			if (typeof a === 'number') parts.push([a, a]);
			else parts.push(...a);
		};
		for (let first = true; ; first = false) {
			const c = this.peek();
			if (c === undefined) return fail(5019);
			if (c === ']' && !first) break;
			const from = this.classAtom();
			if (this.peek() !== '-' || this.peek(1) === undefined || this.peek(1) === ']') {
				add(from);
				continue;
			}
			if (typeof from !== 'number') {
				// "[\w-z]": the hyphen after a class escape is a literal.
				add(from);
				continue;
			}
			this.pos++;
			const to = this.classAtom();
			if (typeof to !== 'number' || to < from) fail(5021);
			parts.push([from, to as number]);
		}
		this.pos++;
		return { kind: 'set', ranges: rangeSet(parts), negated };
	}

	private classAtom(): ClassAtom {
		const c = this.peek() as string;
		this.pos++;
		if (c !== '\\') return c.charCodeAt(0);
		const e = this.peek();
		if (e === undefined) return fail(5017);
		const set = CLASS_ESCAPES[e];
		if (set) {
			this.pos++;
			return set;
		}
		return this.characterEscape(true);
	}
}

/** Parses a VBScript pattern: errors 5017 to 5021 as VBScript raises them. */
export const parsePattern = (pattern: string): ParsedPattern => new Parser(pattern).parse();
