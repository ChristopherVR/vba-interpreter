// The bookkeeping of the RegExp engine (regexp-engine.ts): its backtrack stack, which records the
// choices to go back to and how to undo what was done since, and its step budget.
import { pollWork, type VbaEnv } from '../env';
import { VbaAbort, VbaRuntimeError } from '../errors';

/** Steps between two checks of the budget and the meter. */
const CHUNK = 8192;
/** Steps a search may take per code unit of its subject, on top of `maxIterations`. */
const PER_UNIT = 16;

// Backtrack stack entries, four numbers each: a tag and three values.
/** Resume at pc, pos. */
export const CHOICE = 0;
/** Restore caps[slot] = old. */
export const CAPTURE = 1;
/** Restore opens[group] = old. */
export const OPEN = 2;
/** Restore counts[r], starts[r]. */
export const COUNTER = 3;
/** The star at pc took n units from base: give one back. */
export const GREEDY = 4;
/** The star at pc took n units from base: take one more. */
export const LAZY = 5;

/** The backtrack stack and step budget of one matcher. */
export class Trail {
	protected stack = new Int32Array(1024);
	protected sp = 0;
	protected untilPoll = CHUNK;
	private used = 0;
	private readonly budget: number;
	private readonly maxStack: number;

	constructor(
		private readonly env: VbaEnv,
		subjectLength: number,
	) {
		this.budget = env.limits.maxIterations + PER_UNIT * subjectLength;
		this.maxStack = 4 * env.limits.maxArrayElements;
	}

	/** Counts `n` steps; past a chunk, checks the budget and asks the meter. */
	protected spend(n: number): void {
		this.untilPoll -= n;
		if (this.untilPoll <= 0) this.poll();
	}

	protected poll(): void {
		this.used += CHUNK - this.untilPoll;
		this.untilPoll = CHUNK;
		if (this.used > this.budget)
			throw new VbaAbort('limit', `RegExp work limit exceeded (${this.budget} steps)`);
		pollWork(this.env);
	}

	/** Pushes an entry; error 7 past `maxArrayElements` entries. */
	protected push(tag: number, a: number, b: number, c: number): void {
		if (this.sp + 4 > this.stack.length) {
			if (this.sp + 4 > this.maxStack) throw new VbaRuntimeError(7);
			const bigger = new Int32Array(Math.min(this.stack.length * 2, this.maxStack));
			bigger.set(this.stack);
			this.stack = bigger;
		}
		const s = this.stack;
		s[this.sp] = tag;
		s[this.sp + 1] = a;
		s[this.sp + 2] = b;
		s[this.sp + 3] = c;
		this.sp += 4;
	}
}
