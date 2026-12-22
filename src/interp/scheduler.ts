// One run at a time: program runs, events and host callbacks into objects the program made go
// through one queue, each with its own limit guard, and each ends the same way (Terminate queue
// collected, guard closed, outcome mapped). A call that arrives while a run is computing (a
// runtime operation reading a default member, a host member the macro called calling back
// synchronously) runs inside that run instead, as VBA does. A call that arrives while the run is
// parked (waiting on its host, or yielding) queues behind it, so runs never interleave.
import type { VbaRunResult } from '../exec/contract';
import type { CancelSources } from '../exec/limit-guard';
import { VbaCallbackFailure, completed, notRun, outcomeOf } from '../exec/outcome';
import { VbaAbort, flushDebug, type Value } from '../runtime/index';
import { andThen, type MaybePromise } from './async';
import type { InterpreterCore } from './core';
import { collectGarbage } from './executor';
import { escape } from './objects/lifetime';
import type { RunContext } from './run-context';

/**
 * Runs file work whose failure no longer changes the result (the run already failed). It takes a
 * function, so a synchronous throw is caught here too: a run's Promise never rejects.
 */
function settled(work: () => MaybePromise<void>): MaybePromise<void> {
	try {
		const r = work();
		return r instanceof Promise ? r.catch(() => undefined) : undefined;
	} catch {
		return undefined;
	}
}

/** Waits for the closing an End started, or writes back the files still open. */
const closingWork = (closing: MaybePromise<void> | null, flush: () => MaybePromise<void>) =>
	closing === null ? flush : () => closing;

const isValue = (v: unknown): v is Value => typeof v === 'object' && v !== null && 'vt' in v;

export class RunScheduler {
	private queue: Promise<unknown> = Promise.resolve();
	/** Queued or running work. */
	private pending = 0;
	disposed = false;

	constructor(
		private readonly core: InterpreterCore,
		private readonly cancel: CancelSources,
	) {}

	get isRunning(): boolean {
		return this.pending > 0 || this.core.current !== null;
	}

	/** The run a newcomer joins: the one computing now (the newcomer is on its stack). */
	get joinable(): RunContext | null {
		const cur = this.core.current;
		return cur && !cur.suspended ? cur : null;
	}

	/** Runs `work` after everything queued before it. */
	serial<T>(work: () => MaybePromise<T>): Promise<T> {
		this.pending++;
		const next = this.queue.then(work);
		const settled = next.finally(() => this.pending--);
		this.queue = settled.catch(() => undefined);
		return settled;
	}

	/** A program run: `body` in a run of its own, its ending mapped to a result. */
	async execute(
		body: (run: RunContext) => MaybePromise<Value>,
		isFunction: boolean,
	): Promise<VbaRunResult> {
		if (this.disposed) return notRun(51, 'The program was disposed');
		const run = this.start();
		try {
			this.initialize(run);
			const value = await body(run);
			// The host holds what it receives: it never terminates behind the host's back.
			if (isFunction) escape(value);
			await collectGarbage(run);
			// Files still open are written back, so the host sees what the run wrote.
			await this.core.session.files.flush();
			return completed(isFunction ? value : undefined, run.guard.executed);
		} catch (e) {
			const result = this.outcome(e, run);
			await settled(closingWork(this.closing, () => this.core.session.files.flush()));
			this.closing = null;
			return result;
		} finally {
			this.finish(run);
		}
	}

	/** `run` called from inside a run (as `Application.Run`): runs in that run. */
	async nested(
		run: RunContext,
		body: (run: RunContext) => MaybePromise<Value>,
		isFunction: boolean,
	): Promise<VbaRunResult> {
		try {
			const r = body(run);
			const value = r instanceof Promise ? await run.nest(r) : r;
			if (isFunction) escape(value);
			return completed(isFunction ? value : undefined, run.guard.executed);
		} catch (e) {
			return this.outcome(e, run);
		}
	}

	/**
	 * A host's call into an object of the program (a member of a class instance it holds, a
	 * WithEvents handler): inside the current run when it can join it, else a run of its own,
	 * queued behind the work in progress. Failures of a run of its own reach the host as a
	 * `VbaCallbackFailure`; `halted` is what the call answers after `End` or `Stop`.
	 */
	enter<T>(work: (run: RunContext) => MaybePromise<T>, halted: T): MaybePromise<T> {
		const cur = this.joinable;
		if (cur) return work(cur);
		if (this.disposed) throw new VbaCallbackFailure(notRun(51, 'The program was disposed'));
		if (this.pending === 0 && this.core.current === null) return this.callback(work, halted);
		return this.serial(() => this.callback(work, halted));
	}

	/** An event of a form whose host member the run waits on (a modal Show): it runs in that wait. */
	async enterModal<T>(
		waiting: () => boolean,
		work: (run: RunContext) => MaybePromise<T>,
		halted: T,
	): Promise<T> {
		for (;;) {
			const cur = this.core.current;
			if (!cur || !cur.suspended || !waiting()) return this.enter(work, halted);
			if (cur.receptive) return cur.during(work);
			await cur.nextWait();
		}
	}

	private callback<T>(work: (run: RunContext) => MaybePromise<T>, halted: T): MaybePromise<T> {
		const run = this.start();
		this.pending++;
		const done = (value: T): MaybePromise<T> => {
			if (isValue(value)) escape(value);
			const g = andThen(collectGarbage(run), () => this.core.session.files.flush());
			if (g instanceof Promise)
				return g.then(
					() => this.close(run, value),
					(e: unknown) => this.fail(run, e, halted),
				);
			return this.close(run, value);
		};
		// A synchronous throw from the end of the run (a write-back) fails it like any other error.
		const end = (value: T): MaybePromise<T> => {
			try {
				return done(value);
			} catch (e) {
				return this.fail(run, e, halted);
			}
		};
		let r: MaybePromise<T>;
		try {
			this.initialize(run);
			r = work(run);
		} catch (e) {
			return this.fail(run, e, halted);
		}
		if (r instanceof Promise) return r.then(end, (e: unknown) => this.fail(run, e, halted));
		return end(r);
	}

	private close<T>(run: RunContext, value: T): T {
		this.finish(run);
		this.pending--;
		return value;
	}

	/**
	 * Ends a callback that failed or ran `End`: the files it left open are written back (or the
	 * closing `End` started finishes) before the run ends, since its end stops all file work.
	 */
	private fail<T>(run: RunContext, e: unknown, halted: T): MaybePromise<T> {
		const result = this.outcome(e, run);
		const closing = settled(closingWork(this.closing, () => this.core.session.files.flush()));
		this.closing = null;
		const end = (): T => {
			this.close(run, undefined);
			if (result.ok) return halted;
			throw new VbaCallbackFailure(result);
		};
		return closing instanceof Promise ? closing.then(end) : end();
	}

	private initialize(run: RunContext): void {
		run.guard.checkCancel();
		if (this.core.host.debugger) {
			run.debugger = this.core.host.debugger.start(run);
			run.guard.poll();
		}
		this.core.ensureModules();
	}

	private start(): RunContext {
		const run = this.core.newRun(this.cancel);
		this.core.current = run;
		return run;
	}

	private finish(run: RunContext): void {
		run.guard.close();
		flushDebug(this.core.session);
		// File work the run started and left waiting on the platform stops at its next call.
		this.core.session.files.endWork();
		if (this.core.current === run) this.core.current = null;
		run.notify();
	}

	/** Files being closed by an `End`, waited for before the run's result is given. */
	private closing: MaybePromise<void> | null = null;

	private outcome(e: unknown, run: RunContext): VbaRunResult {
		if (e instanceof VbaAbort && e.reason === 'end')
			this.closing = settled(() => this.core.reset());
		const stack = typeof e === 'object' && e !== null ? run.stacks.get(e) : undefined;
		return outcomeOf(e, {
			steps: run.guard.executed,
			projectName: this.core.session.projectName,
			stack,
		});
	}
}
