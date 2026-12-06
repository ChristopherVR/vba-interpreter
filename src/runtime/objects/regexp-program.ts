// A parsed VBScript pattern (regexp-syntax.ts) compiled to the instructions of the backtracking
// engine (regexp-engine.ts). Nothing is built as JavaScript source or handed to `RegExp`: the
// engine runs these instructions itself, so every step it takes is counted against the run's
// limits and a pattern that backtracks catastrophically ends in the time or work limit.
//
// IgnoreCase folds the pattern here (characters and classes, regexp-fold.ts) and the subject
// before matching, so indexes stay those of the original text. MultiLine changes what ^ and $
// see as line ends (\n, \r, U+2028, U+2029).
import { notSupported } from '../errors';
import { withFolds, type Range } from './regexp-charset';
import { refuseDifferences } from './regexp-check';
import { foldUnit } from './regexp-fold';
import { parsePattern, type ReNode } from './regexp-syntax';

/** The engine's operations. */
export const OP = {
	/** Matches `a`, a code unit. */
	char: 0,
	/** Matches a unit of `set`. */
	set: 1,
	/** ^ without MultiLine, then with it. */
	start: 2,
	lineStart: 3,
	/** $ without MultiLine, then with it. */
	end: 4,
	lineEnd: 5,
	/** \b, then \B. */
	boundary: 6,
	notBoundary: 7,
	/** Tries `a`, then `b` when what follows fails. */
	split: 8,
	/** Goes on at `a`. */
	jump: 9,
	/** Opens, then closes, capture group `a`. */
	open: 10,
	close: 11,
	/** The text group `a` captured (nothing when it took no part). */
	backref: 12,
	/** A lookahead (`negated`) whose body follows, up to `succeed`; goes on at `a`. */
	look: 13,
	succeed: 14,
	/** Repetition `a` (a counter): starts it, decides on another round (exit `b`), starts a round
	 * (clearing the capture slots in `clear`) and ends one (back to `b`). */
	repeatInit: 15,
	repeatLoop: 16,
	repeatRound: 17,
	repeatEnd: 18,
	/** A repetition of one code unit of `set`, without a counter. */
	star: 19,
	match: 20,
} as const;

/** The code units a class matches, one bit each (negation already applied). */
export type UnitSet = Uint32Array;

/** One instruction. Every instruction has every field, so the engine reads one shape. */
export interface Inst {
	readonly op: number;
	a: number;
	b: number;
	readonly min: number;
	readonly max: number;
	readonly greedy: boolean;
	readonly negated: boolean;
	readonly set: UnitSet | null;
	readonly clear: readonly number[] | null;
}

/** A compiled pattern. */
export interface CompiledPattern {
	readonly code: readonly Inst[];
	/** Capture groups. */
	readonly groups: number;
	/** Counters the repetitions use. */
	readonly counters: number;
	/** Match against `foldText(subject)` (IgnoreCase). */
	readonly folded: boolean;
	/** A unit every match starts with, or -1: the search skips to it. */
	readonly first: number;
	/** The pattern only matches at the start of the subject. */
	readonly anchored: boolean;
}

/** Deeper nesting is refused rather than risk the stack of the parser and the engine. */
const MAX_DEPTH = 200;

export const unitSet = (ranges: readonly Range[], negated: boolean): UnitSet => {
	const bits = new Uint32Array(2048);
	for (const [lo, hi] of ranges) for (let u = lo; u <= hi; u++) bits[u >>> 5]! |= 1 << (u & 31);
	if (negated) for (let i = 0; i < bits.length; i++) bits[i] = ~bits[i]!;
	return bits;
};

export const inSet = (set: UnitSet, unit: number): boolean =>
	((set[unit >>> 5]! >>> (unit & 31)) & 1) === 1;

/** The capture groups inside a node. */
function groupsIn(n: ReNode, out: number[] = []): number[] {
	if (n.kind === 'group') out.push(n.index);
	if ('body' in n) groupsIn(n.body, out);
	else if (n.kind === 'seq') for (const i of n.items) groupsIn(i, out);
	else if (n.kind === 'alt') for (const o of n.options) groupsIn(o, out);
	return out;
}

class Builder {
	readonly code: Inst[] = [];
	counters = 0;

	constructor(
		private readonly fold: boolean,
		private readonly multiLine: boolean,
	) {}

	emit(op: number, f: Partial<Inst> = {}): number {
		this.code.push({
			op,
			a: 0,
			b: 0,
			min: 0,
			max: 0,
			greedy: true,
			negated: false,
			set: null,
			clear: null,
			...f,
		});
		return this.code.length - 1;
	}

	private at(pc: number): Inst {
		return this.code[pc] as Inst;
	}

	/** The set of a node that is exactly one code unit, else null. */
	private single(n: ReNode): UnitSet | null {
		if (n.kind === 'nc') return this.single(n.body);
		if (n.kind === 'char') {
			const u = this.fold ? foldUnit(n.unit) : n.unit;
			return unitSet([[u, u]], false);
		}
		if (n.kind === 'set') return unitSet(this.fold ? withFolds(n.ranges) : n.ranges, n.negated);
		return null;
	}

	node(n: ReNode, depth: number): void {
		if (depth > MAX_DEPTH) notSupported(`A RegExp pattern nested more than ${MAX_DEPTH} deep`);
		switch (n.kind) {
			case 'char':
				this.emit(OP.char, { a: this.fold ? foldUnit(n.unit) : n.unit });
				return;
			case 'set':
				this.emit(OP.set, { set: this.single(n) });
				return;
			case 'assert':
				this.emit(
					n.what === '^'
						? this.multiLine
							? OP.lineStart
							: OP.start
						: n.what === '$'
							? this.multiLine
								? OP.lineEnd
								: OP.end
							: n.what === 'b'
								? OP.boundary
								: OP.notBoundary,
				);
				return;
			case 'look': {
				const look = this.emit(OP.look, { negated: n.negated });
				this.node(n.body, depth + 1);
				this.emit(OP.succeed);
				this.at(look).a = this.code.length;
				return;
			}
			case 'group':
				this.emit(OP.open, { a: n.index });
				this.node(n.body, depth + 1);
				this.emit(OP.close, { a: n.index });
				return;
			case 'nc':
				return this.node(n.body, depth + 1);
			case 'backref':
				this.emit(OP.backref, { a: n.index });
				return;
			case 'seq':
				for (const item of n.items) this.node(item, depth + 1);
				return;
			case 'alt':
				return this.alternation(n.options, depth);
			case 'repeat':
				return this.repeat(n, depth);
		}
	}

	private alternation(options: readonly ReNode[], depth: number): void {
		const jumps: number[] = [];
		options.forEach((option, i) => {
			const last = i === options.length - 1;
			const split = last ? -1 : this.emit(OP.split);
			if (!last) this.at(split).a = split + 1;
			this.node(option, depth + 1);
			if (last) return;
			jumps.push(this.emit(OP.jump));
			this.at(split).b = this.code.length;
		});
		for (const j of jumps) this.at(j).a = this.code.length;
	}

	private repeat(n: Extract<ReNode, { kind: 'repeat' }>, depth: number): void {
		const { min, max } = n;
		const greedy = !n.lazy;
		const set = this.single(n.body);
		if (set) {
			this.emit(OP.star, { set, min, max, greedy });
			return;
		}
		const a = this.counters++;
		const clear = groupsIn(n.body).flatMap((g) => [2 * g, 2 * g + 1]);
		this.emit(OP.repeatInit, { a });
		const loop = this.emit(OP.repeatLoop, { a, min, max, greedy });
		this.emit(OP.repeatRound, { a, clear });
		this.node(n.body, depth + 1);
		this.emit(OP.repeatEnd, { a, b: loop, min });
		this.at(loop).b = this.code.length;
	}
}

/**
 * Compiles a VBScript pattern: VBScript's errors 5017 to 5021 for a bad pattern, error 445 for
 * one whose matching may differ from VBScript's (regexp-check.ts).
 */
export function compilePattern(
	pattern: string,
	options: { readonly ignoreCase: boolean; readonly multiLine: boolean },
): CompiledPattern {
	const parsed = parsePattern(pattern);
	refuseDifferences(parsed.root);
	const b = new Builder(options.ignoreCase, options.multiLine);
	b.node(parsed.root, 0);
	b.emit(OP.match);
	const head = b.code[0] as Inst;
	return {
		code: b.code,
		groups: parsed.groups,
		counters: b.counters,
		folded: options.ignoreCase,
		first: head.op === OP.char ? head.a : -1,
		anchored: head.op === OP.start,
	};
}
