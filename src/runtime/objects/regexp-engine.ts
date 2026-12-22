// The backtracking engine VBScript.RegExp runs on: alternatives in order, greedy and lazy
// repetitions, atomic lookaheads, a back reference to a group that took no part matches nothing,
// over the instructions of regexp-program.ts. Two rules, seen in Excel, are not ECMAScript's: a
// group keeps its capture when a later round of a repetition does not set it ("(?:(a)|b)+" on
// "ab" gives "a"), and a round that matches nothing is accepted and ends the repetition ("(a*)*"
// captures "", "(?:|a)*" matches "").
//
// Every instruction and every step back is counted. One search may take `maxIterations` steps
// plus 16 per code unit of the subject before it ends the run (a `VbaAbort`, as Like does), and
// it asks the environment's meter every few thousand steps whether the run is out of time or
// cancelled, so a pattern that backtracks catastrophically ("^(a+)+$") cannot hold the thread.
// The backtrack stack is bounded too: past `maxArrayElements` entries the search raises error 7.
import type { VbaEnv } from '../env';
import { OP, type CompiledPattern, type Inst } from './regexp-program';
import { inSet } from './regexp-sets';
import { CAPTURE, CHOICE, COUNTER, GREEDY, LAZY, OPEN, Trail } from './regexp-trail';

const isLineEnd = (u: number): boolean => u === 10 || u === 13 || u === 0x2028 || u === 0x2029;
const isWord = (u: number): boolean =>
	(u >= 48 && u <= 57) || (u >= 65 && u <= 90) || u === 95 || (u >= 97 && u <= 122);

/** One search's state; reused for the searches of one Execute, Replace or Test. */
export class Matcher extends Trail {
	/** Capture slots: start and end of each group (index 0 the match), -1 when unset. */
	readonly caps: Int32Array;
	private readonly opens: Int32Array;
	private readonly counts: Float64Array;
	private readonly starts: Int32Array;
	private readonly code: readonly Inst[];

	constructor(
		private readonly p: CompiledPattern,
		private readonly text: string,
		env: VbaEnv,
	) {
		super(env, text.length);
		this.code = p.code;
		this.caps = new Int32Array(2 * (p.groups + 1));
		this.opens = new Int32Array(p.groups + 1);
		this.counts = new Float64Array(p.counters);
		this.starts = new Int32Array(p.counters);
	}

	/** The first match at `from` or after: true with `caps` set, or false. */
	search(from: number): boolean {
		const { text, p } = this;
		const unit = p.first >= 0 ? String.fromCharCode(p.first) : '';
		for (let s = from; s <= text.length; s++) {
			if (p.anchored && s > 0) return false;
			if (unit) {
				s = text.indexOf(unit, s);
				if (s < 0) return false;
			}
			this.caps.fill(-1);
			this.sp = 0;
			const end = this.run(0, s);
			if (end >= 0) {
				this.caps[0] = s;
				this.caps[1] = end;
				return true;
			}
			this.spend(1);
		}
		return false;
	}

	/** Undoes the stack down to `base`. */
	private unwind(base: number): void {
		const s = this.stack;
		while (this.sp > base) {
			this.sp -= 4;
			this.undo(s[this.sp] as number, this.sp);
		}
	}

	private undo(tag: number, at: number): void {
		const s = this.stack;
		const a = s[at + 1] as number;
		if (tag === CAPTURE) this.caps[a] = s[at + 2] as number;
		else if (tag === OPEN) this.opens[a] = s[at + 2] as number;
		else if (tag === COUNTER) {
			this.counts[a] = s[at + 2] as number;
			this.starts[a] = s[at + 3] as number;
		}
	}

	/** After a lookahead matched: drops its choices, keeps the undo of what it captured. */
	private keepCaptures(base: number): void {
		const s = this.stack;
		let to = base;
		for (let at = base; at < this.sp; at += 4) {
			if (s[at] !== CAPTURE) continue;
			s.copyWithin(to, at, at + 4);
			to += 4;
		}
		this.sp = to;
	}

	/** Runs from `pc` at `pos`: the end position of a match, or -1 when every choice failed. */
	private run(pc: number, pos: number): number {
		const { text, code, caps, opens, counts, starts } = this;
		const len = text.length;
		const base = this.sp;
		for (;;) {
			if (--this.untilPoll <= 0) this.poll();
			const i = code[pc] as Inst;
			let ok = true;
			switch (i.op) {
				case OP.char:
					ok = pos < len && text.charCodeAt(pos) === i.a;
					if (ok) pos++;
					break;
				case OP.set:
					ok = pos < len && inSet(i.set as Uint32Array, text.charCodeAt(pos));
					if (ok) pos++;
					break;
				case OP.start:
					ok = pos === 0;
					break;
				case OP.lineStart:
					ok = pos === 0 || isLineEnd(text.charCodeAt(pos - 1));
					break;
				case OP.end:
					ok = pos === len;
					break;
				case OP.lineEnd:
					ok = pos === len || isLineEnd(text.charCodeAt(pos));
					break;
				case OP.boundary:
				case OP.notBoundary: {
					const before = pos > 0 && isWord(text.charCodeAt(pos - 1));
					const after = pos < len && isWord(text.charCodeAt(pos));
					ok = (before !== after) === (i.op === OP.boundary);
					break;
				}
				case OP.split:
					this.push(CHOICE, i.b, pos, 0);
					pc = i.a;
					continue;
				case OP.jump:
					pc = i.a;
					continue;
				case OP.open:
					this.push(OPEN, i.a, opens[i.a] as number, 0);
					opens[i.a] = pos;
					break;
				case OP.close: {
					const slot = 2 * i.a;
					this.push(CAPTURE, slot, caps[slot] as number, 0);
					this.push(CAPTURE, slot + 1, caps[slot + 1] as number, 0);
					caps[slot] = opens[i.a] as number;
					caps[slot + 1] = pos;
					break;
				}
				case OP.backref: {
					const from = caps[2 * i.a] as number;
					const to = caps[2 * i.a + 1] as number;
					if (from < 0 || to < 0) break;
					const n = to - from;
					ok = pos + n <= len && text.startsWith(text.slice(from, to), pos);
					this.spend(n);
					if (ok) pos += n;
					break;
				}
				case OP.look: {
					const mark = this.sp;
					const found = this.run(pc + 1, pos) >= 0;
					if (found && i.negated) this.unwind(mark);
					else if (found) this.keepCaptures(mark);
					ok = found !== i.negated;
					if (ok) {
						pc = i.a;
						continue;
					}
					break;
				}
				case OP.succeed:
				case OP.match:
					return pos;
				case OP.repeatInit:
					this.push(COUNTER, i.a, counts[i.a] as number, starts[i.a] as number);
					counts[i.a] = 0;
					starts[i.a] = -1;
					break;
				case OP.repeatLoop: {
					const n = counts[i.a] as number;
					if (n < i.min) break;
					if (n >= i.max) {
						pc = i.b;
						continue;
					}
					if (i.greedy) this.push(CHOICE, i.b, pos, 0);
					else {
						this.push(CHOICE, pc + 1, pos, 0);
						pc = i.b;
						continue;
					}
					break;
				}
				case OP.repeatRound: {
					this.push(COUNTER, i.a, counts[i.a] as number, starts[i.a] as number);
					starts[i.a] = pos;
					break;
				}
				case OP.repeatEnd: {
					const n = counts[i.a] as number;
					// A round past the minimum that matched nothing is the last one.
					if (n >= i.min && pos === starts[i.a]) break;
					this.push(COUNTER, i.a, n, starts[i.a] as number);
					counts[i.a] = n + 1;
					pc = i.b;
					continue;
				}
				case OP.star: {
					const set = i.set as Uint32Array;
					const want = i.greedy ? Math.min(i.max, len - pos) : Math.min(i.min, len - pos);
					let n = 0;
					while (n < want && inSet(set, text.charCodeAt(pos + n))) n++;
					this.spend(n);
					ok = n >= i.min;
					if (!ok) break;
					if (i.greedy ? n > i.min : n < i.max) this.push(i.greedy ? GREEDY : LAZY, pc, pos, n);
					pos += n;
					break;
				}
			}
			if (ok) {
				pc++;
				continue;
			}
			// Back to the latest choice, undoing what was done since.
			for (;;) {
				if (this.sp === base) return -1;
				if (--this.untilPoll <= 0) this.poll();
				const at = this.sp - 4;
				const s = this.stack;
				const tag = s[at] as number;
				if (tag === GREEDY || tag === LAZY) {
					const star = code[s[at + 1] as number] as Inst;
					const from = s[at + 2] as number;
					let n = s[at + 3] as number;
					if (tag === GREEDY) n--;
					else if (from + n < len && inSet(star.set as Uint32Array, text.charCodeAt(from + n))) n++;
					else {
						this.sp = at;
						continue;
					}
					if (tag === GREEDY ? n > star.min : n < star.max) s[at + 3] = n;
					else this.sp = at;
					pc = (s[at + 1] as number) + 1;
					pos = from + n;
					break;
				}
				this.sp = at;
				if (tag === CHOICE) {
					pc = s[at + 1] as number;
					pos = s[at + 2] as number;
					break;
				}
				this.undo(tag, at);
			}
		}
	}
}
