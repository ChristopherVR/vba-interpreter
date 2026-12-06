// Execution bounds of one run: statements executed, wall-clock time, call depth and cancellation.
// The clock and the signal are read every `CHECK_EVERY` steps, so the hot path is one decrement.
import type { VbaExecLimits } from '../exec/contract';
import { VbaAbort, VbaRuntimeError } from '../runtime/index';

const CHECK_EVERY = 2048;

export class LimitGuard {
	steps = 0;
	depth = 0;
	private untilCheck = CHECK_EVERY;
	private readonly deadline: number;
	/** Set when the run ended because the call depth limit raised error 28. */
	depthExceeded = false;

	constructor(
		readonly limits: VbaExecLimits,
		private readonly signal: AbortSignal | undefined,
		private readonly now: () => number = Date.now,
	) {
		this.deadline = now() + limits.maxMillis;
		this.checkSignal();
	}

	/** Counts one statement; checks the step budget, and the clock and signal now and then. */
	step(): void {
		if (--this.untilCheck > 0) return;
		this.slowCheck();
	}

	private slowCheck(): void {
		this.steps += CHECK_EVERY - this.untilCheck;
		this.untilCheck = CHECK_EVERY;
		if (this.steps > this.limits.maxSteps)
			throw new VbaAbort('limit', `Step limit exceeded (${this.limits.maxSteps} statements)`);
		if (this.now() > this.deadline)
			throw new VbaAbort('limit', `Time limit exceeded (${this.limits.maxMillis} ms)`);
		this.checkSignal();
	}

	private checkSignal(): void {
		if (this.signal?.aborted) throw new VbaAbort('cancel', 'The run was cancelled');
	}

	/** Statements executed so far. */
	get executed(): number {
		return this.steps + (CHECK_EVERY - this.untilCheck);
	}

	/** Enters a procedure: error 28 (Out of stack space) past the call depth limit, as VBA. */
	enter(): void {
		if (++this.depth > this.limits.maxCallDepth) {
			this.depth--;
			this.depthExceeded = true;
			throw new VbaRuntimeError(28);
		}
	}

	leave(): void {
		this.depth--;
	}
}
