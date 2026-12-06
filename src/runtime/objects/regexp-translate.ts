// VBScript patterns to JavaScript RegExp. The parsed tree (regexp-syntax.ts) is written out as an
// equivalent JavaScript pattern, never evaluated as code. What differs is translated:
//
// - ".", \s and \S become explicit classes (regexp-charset.ts); octal escapes and back references
//   are written so JavaScript cannot read them another way ("\1" then "0" is "(?:\1)0");
// - IgnoreCase does not use the "i" flag, whose folding is Unicode's: the subject is folded with
//   VBScript's table (regexp-fold.ts) and the pattern's characters and classes with it, so indexes
//   stay those of the original text;
// - MultiLine is the "m" flag: ^ and $ see the same line ends (\n, \r, U+2028, U+2029).
//
// What JavaScript cannot express identically is refused with error 445, never approximated. Two
// differences of the matching itself are known from Excel (conformance case regexp_submatches):
//
// - VBScript keeps a group's capture from an earlier repetition when a later one does not set it
//   ("(?:(a)|b)+" on "ab" gives "a"); JavaScript clears it. A capture group that might not take
//   part in every repetition of a group repeated more than once is refused, as is a back
//   reference to a group from inside that group within such a repetition;
// - VBScript accepts a repetition that matches nothing and stops there ("(a*)*" captures "" and
//   "(?:|a)*" matches ""); JavaScript rejects it and goes on. A variable repetition of something
//   that can match nothing is refused, unless it only asserts (lookaheads) and captures nothing.
import { notSupported } from '../errors';
import { classSource, unitSource, withFolds } from './regexp-charset';
import { foldUnit } from './regexp-fold';
import { parsePattern, type ReNode } from './regexp-syntax';

/** A pattern ready to run: the JavaScript RegExp and how to prepare a subject for it. */
export interface CompiledPattern {
	/** Global, with indices ("gd"), plus "m" for MultiLine. Shared: reset `lastIndex` first. */
	readonly regex: RegExp;
	readonly groups: number;
	/** Match against `foldText(subject)` (IgnoreCase). */
	readonly folded: boolean;
}

/** True when the node can match the empty string. */
function nullable(n: ReNode): boolean {
	switch (n.kind) {
		case 'char':
		case 'set':
			return false;
		case 'assert':
		case 'look':
		case 'backref':
			return true;
		case 'group':
		case 'nc':
			return nullable(n.body);
		case 'seq':
			return n.items.every(nullable);
		case 'alt':
			return n.options.some(nullable);
		case 'repeat':
			return n.min === 0 || nullable(n.body);
	}
}

/** True when the node only asserts: it never consumes a character. */
function zeroWidth(n: ReNode): boolean {
	switch (n.kind) {
		case 'assert':
		case 'look':
			return true;
		case 'group':
		case 'nc':
		case 'repeat':
			return zeroWidth(n.body);
		case 'seq':
			return n.items.every(zeroWidth);
		case 'alt':
			return n.options.every(zeroWidth);
		default:
			return false;
	}
}

function captures(n: ReNode): boolean {
	switch (n.kind) {
		case 'group':
			return true;
		case 'look':
		case 'nc':
		case 'repeat':
			return captures(n.body);
		case 'seq':
			return n.items.some(captures);
		case 'alt':
			return n.options.some(captures);
		default:
			return false;
	}
}

/** Where a node sits: inside a repetition, and whether it may skip one of its iterations. */
interface Context {
	/** Inside a group repeated more than once. */
	readonly looped: boolean;
	/** Inside such a group, behind an alternative, an optional repetition or a lookahead. */
	readonly conditional: boolean;
	/** The groups open around the node that are inside such a repetition. */
	readonly loopedGroups: ReadonlySet<number>;
}

const TOP: Context = { looped: false, conditional: false, loopedGroups: new Set() };

/** Refuses what JavaScript would match differently (see the module comment). */
function check(n: ReNode, ctx: Context): void {
	const branch = (c: Context): Context => (c.looped ? { ...c, conditional: true } : c);
	switch (n.kind) {
		case 'group': {
			if (ctx.conditional)
				notSupported('A RegExp capture group that may skip a repetition of its enclosing group');
			const inner = ctx.looped
				? { ...ctx, loopedGroups: new Set([...ctx.loopedGroups, n.index]) }
				: ctx;
			return check(n.body, inner);
		}
		case 'backref':
			if (ctx.loopedGroups.has(n.index))
				notSupported('A RegExp back reference to its own group inside a repetition');
			return;
		case 'look':
			return check(n.body, branch(ctx));
		case 'nc':
			return check(n.body, ctx);
		case 'seq':
			for (const item of n.items) check(item, ctx);
			return;
		case 'alt':
			for (const option of n.options) check(option, branch(ctx));
			return;
		case 'repeat': {
			// A lone back reference has no choice to make: empty or not, both engines stop alike.
			const choice = n.body.kind !== 'backref' && nullable(n.body);
			if (n.max > n.min && choice && !(zeroWidth(n.body) && !captures(n.body)))
				notSupported('A RegExp repetition of something that can match nothing');
			let inner = n.min === 0 ? branch(ctx) : ctx;
			if (n.max > 1) inner = { ...inner, looped: true };
			return check(n.body, inner);
		}
		default:
			return;
	}
}

/** The JavaScript source of a node; `atom` wraps it so a quantifier applies to all of it. */
function emit(n: ReNode, fold: boolean, atom = false): string {
	switch (n.kind) {
		case 'char':
			return unitSource(fold ? foldUnit(n.unit) : n.unit);
		case 'set':
			return classSource(fold ? withFolds(n.ranges) : n.ranges, n.negated);
		case 'assert':
			return n.what === '^' || n.what === '$' ? n.what : `\\${n.what}`;
		case 'look':
			return `(?${n.negated ? '!' : '='}${emit(n.body, fold)})`;
		case 'group':
			return `(${emit(n.body, fold)})`;
		case 'nc':
			return `(?:${emit(n.body, fold)})`;
		case 'backref':
			return `(?:\\${n.index})`;
		case 'seq': {
			const s = n.items.map((i) => emit(i, fold)).join('');
			return atom || n.items.length === 0 ? `(?:${s})` : s;
		}
		case 'alt': {
			const s = n.options.map((o) => emit(o, fold)).join('|');
			return `(?:${s})`;
		}
		case 'repeat': {
			const max = n.max === Infinity ? '' : String(n.max);
			return `${emit(n.body, fold, true)}{${n.min},${max}}${n.lazy ? '?' : ''}`;
		}
	}
}

/**
 * Compiles a VBScript pattern: VBScript's errors 5017 to 5021 for a bad pattern, error 445 for
 * one JavaScript cannot run identically. The result never runs code built from the pattern; it is
 * a RegExp over an escaped translation.
 *
 * Matching is JavaScript's backtracking engine, which cannot be interrupted while it runs: a
 * pattern with nested repetitions ("(a+)+b") can take exponential time on a subject that almost
 * matches, as it can in VBScript. The executors' time limits are checked only between
 * statements, so the hard stop for such a pattern is the host's `Worker.terminate()`.
 */
export function compilePattern(
	pattern: string,
	options: { readonly ignoreCase: boolean; readonly multiLine: boolean },
): CompiledPattern {
	const parsed = parsePattern(pattern);
	check(parsed.root, TOP);
	const source = emit(parsed.root, options.ignoreCase);
	return {
		regex: new RegExp(source, options.multiLine ? 'gdm' : 'gd'),
		groups: parsed.groups,
		folded: options.ignoreCase,
	};
}
