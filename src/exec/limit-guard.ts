// Execution bounds of one run: statements executed, wall-clock time, call depth and cancellation.
// The hot path is one decrement per statement. The clock, the signal and the host's cancel
// callback are read at a check, whose interval adapts to time: checks come about every
// CHECK_TARGET_MS whatever a statement costs, and a big runtime operation (reported through the
// environment's `WorkMeter`) forces a check after it. A run that has computed for `yieldMillis`
// without waiting yields to the event loop, so a signal aborted by the same thread is seen.
import type { VbaExecLimits } from './contract';
import { LastingRace } from './lasting-race';
import { VbaAbort, VbaRuntimeError, type WorkMeter } from '../runtime/index';

const MAX_INTERVAL = 2048;
const MIN_INTERVAL = 16;
const CHECK_TARGET_MS = 4;

/** How a run is cancelled from outside: an AbortSignal, and a callback read synchronously. */
export interface CancelSources {
	readonly signal?: AbortSignal | undefined;
	/** Read at every check: lets a host stop a loop that never waits (an `Atomics.load`). */
	readonly isCancelled?: (() => boolean) | undefined;
	/** Yield to the event loop after this much uninterrupted computing (0: never). */
	readonly yieldMillis?: number | undefined;
}

const limitHit = (limits: VbaExecLimits) =>
	new VbaAbort('limit', `Time limit exceeded (${limits.maxMillis} ms)`);
const cancelled = () => new VbaAbort('cancel', 'The run was cancelled');

/**
 * Enforces one run's step, time and call depth limits and its cancel sources. An executor creates
 * one per run, calls it at every statement and procedure entry, and passes it to the runtime as
 * the environment's work meter.
 */
export class LimitGuard implements WorkMeter {
	depth = 0;
	private steps = 0;
	private interval = MAX_INTERVAL;
	private untilCheck = MAX_INTERVAL;
	private lastCheck: number;
	private nextYield: number;
	private readonly deadline: number;
	/**
	 * Rejects when the run is cancelled or out of time; every wait on a host races it, so a host
	 * that never answers cannot hang the run. One per run, made on the first wait; a wait that is
	 * over leaves nothing in it.
	 */
	private race: LastingRace | undefined;
	private release: (() => void) | undefined;
	private rejectWait: ((why: VbaAbort) => void) | undefined;
	/** What ended the run: thrown again by whatever goes on in it. */
	private ended: VbaAbort | undefined;

	constructor(
		readonly limits: VbaExecLimits,
		private readonly cancel: CancelSources = {},
		private readonly now: () => number = Date.now,
	) {
		const start = now();
		this.scheduleCheck();
		this.lastCheck = start;
		this.deadline = start + limits.maxMillis;
		this.nextYield = cancel.yieldMillis ? start + cancel.yieldMillis : Infinity;
	}

	/**
	 * Counts one statement. True when the run should yield to the event loop before the next
	 * statement (only ever at a check).
	 */
	step(): boolean {
		if (--this.untilCheck > 0) return false;
		return this.check();
	}

	/** A big operation's work: the next statement checks the clock. */
	charge(_work: number): void {
		this.steps += this.interval - this.untilCheck;
		this.interval = this.untilCheck = 1;
	}

	/** Inside one long runtime operation: ends the run when it is out of time or cancelled. */
	poll(): void {
		if (this.now() > this.deadline) throw this.end(limitHit(this.limits));
		this.checkCancel();
	}

	private check(): boolean {
		this.checkEnded();
		// Until scheduleCheck resets the interval, executed already includes its steps.
		// Commit them only after every abort check, so a throwing check counts them once.
		const executed = this.executed;
		if (executed > this.limits.maxSteps)
			throw this.end(
				new VbaAbort('limit', `Step limit exceeded (${this.limits.maxSteps} statements)`),
			);
		const t = this.now();
		if (t > this.deadline) throw this.end(limitHit(this.limits));
		this.checkCancel();
		this.steps = executed;
		const elapsed = t - this.lastCheck;
		this.lastCheck = t;
		if (elapsed > CHECK_TARGET_MS) this.interval = Math.max(MIN_INTERVAL, this.interval >> 1);
		else if (elapsed < CHECK_TARGET_MS / 4)
			this.interval = Math.min(MAX_INTERVAL, this.interval * 2);
		this.scheduleCheck();
		return t >= this.nextYield;
	}

	// Clock checks can be adaptive, but the first statement beyond maxSteps
	// must be checked even for a short run or a chain of asynchronous events.
	private scheduleCheck(): void {
		const remaining = Math.floor(this.limits.maxSteps) - this.steps;
		if (remaining < this.interval) this.interval = Math.max(1, remaining + 1);
		this.untilCheck = this.interval;
	}

	/** Raises the cancel abort when the signal or the host's callback says so. */
	checkCancel(): void {
		if (this.cancel.signal?.aborted || this.cancel.isCancelled?.()) throw this.end(cancelled());
	}

	/**
	 * Waits for a host's Promise, racing the run's cancel and time limit. `pending` is handled
	 * before the checks, so when one of them throws its later rejection is not reported as
	 * unhandled (the run is over and its outcome is the check's).
	 */
	wait<T>(pending: Promise<T>): Promise<T> {
		try {
			this.checkEnded();
			this.checkCancel();
			if (this.now() > this.deadline) throw this.end(limitHit(this.limits));
		} catch (e) {
			pending.catch(() => undefined);
			throw e;
		}
		return (this.race ??= new LastingRace(this.aborted())).against(pending);
	}

	/** Yields to the event loop (a `yieldMillis` slice is over), racing cancel and the time limit. */
	pause(): Promise<void> {
		this.nextYield = this.now() + (this.cancel.yieldMillis ?? 0);
		return this.wait(new Promise<void>((resolve) => setTimeout(resolve, 0)));
	}

	private aborted(): Promise<never> {
		let reject: (e: VbaAbort) => void = () => undefined;
		const p = new Promise<never>((_, r) => {
			reject = r;
		});
		this.rejectWait = reject;
		const timer = setTimeout(
			() => reject(this.end(limitHit(this.limits))),
			Math.max(0, this.deadline - this.now()),
		);
		(timer as { unref?: () => void }).unref?.();
		const signal = this.cancel.signal;
		const onAbort = () => reject(this.end(cancelled()));
		signal?.addEventListener('abort', onAbort, { once: true });
		this.release = () => {
			clearTimeout(timer);
			signal?.removeEventListener('abort', onAbort);
		};
		return p;
	}

	/**
	 * Ends what is left of a run that is over: an instruction that still waited for its host when
	 * the run was cancelled or out of time goes no further once the host answers.
	 */
	checkEnded(): void {
		if (this.ended) throw this.ended;
		if (this.cancel.signal?.aborted) throw this.end(cancelled());
	}

	private end(why: VbaAbort): VbaAbort {
		return (this.ended ??= why);
	}

	/**
	 * Ends the run from outside for `why`: its next statement, or the wait it is in, throws it. The
	 * executor still closes the guard when the run has left its procedures.
	 */
	abort(why: VbaAbort): void {
		const ended = this.end(why);
		this.charge(0);
		this.rejectWait?.(ended);
	}

	/** Ends the run: stops the abort timer and listener, and whatever still runs in it. */
	close(): void {
		this.end(new VbaAbort('cancel', 'The run is over'));
		this.charge(0);
		this.release?.();
		this.release = undefined;
	}

	/** Step attempts, including a final check that prevented execution. */
	get executed(): number {
		return this.steps + (this.interval - this.untilCheck);
	}

	/**
	 * Enters a procedure: error 28 (Out of stack space) past the call depth limit, as VBA. An
	 * aborted signal is seen here too (reading it is cheap); `isCancelled` waits for the next check.
	 */
	enter(): void {
		this.checkEnded();
		if (++this.depth > this.limits.maxCallDepth) {
			this.depth--;
			throw new VbaRuntimeError(28);
		}
	}

	leave(): void {
		this.depth--;
	}
}
