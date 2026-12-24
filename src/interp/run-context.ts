// What one `run` or `fireEvent` shares across its frames: the session, the limit guard, the
// interpreter's services, the objects waiting for Class_Terminate, and where errors came from.
import type { VbaStackFrame } from '../exec/contract';
import { TerminationQueue, type VbaSession } from '../runtime/index';
import type { LimitGuard } from '../exec/limit-guard';
import type { MaybePromise } from './async';
import type { RunDebugger } from './debugger';
import type { Services } from './services';

/** An object whose last counted reference went (or a new one nobody holds yet). */
export interface Terminable {
	terminate(run: RunContext): unknown;
}

/** Something outside the run that it waits for: its host, the debugger, or its turn to go on. */
interface Wait {
	/** The run waits on its host: events of a form shown modally may run meanwhile. */
	readonly open: boolean;
	/** Handlers running inside the wait. */
	readonly work: Promise<void>[];
	failure?: { readonly error: unknown };
	/** What was waited for has come. */
	over?: true;
}

/** A run a host member started and waits for, and the wait of the run on that member. */
interface NestedRun {
	host?: Wait;
}

/** The handlers inside a wait have ended, those they let in too. */
async function drained(wait: Wait): Promise<void> {
	while (wait.work.length > 0) await wait.work.shift();
}

export class RunContext {
	debugger: RunDebugger | undefined;
	/** Objects to check for Class_Terminate at the end of the statement that dropped them. */
	readonly terminations = new TerminationQueue<Terminable>();
	/** The place among the terminations of an object held since an earlier part of the statement. */
	releasing: number | undefined;
	/** The procedures each unhandled error left, innermost first. */
	readonly stacks = new WeakMap<object, VbaStackFrame[]>();
	/**
	 * Errors a handler may not trap: `null` for every frame (an error that left an event handler),
	 * else only the frame that raised it (recursive GoSub out of stack space).
	 */
	readonly untrappable = new WeakMap<object, unknown>();
	/**
	 * True while the run is parked: waiting on its host or yielding (`yieldMillis`). A call into
	 * the program then queues behind the run; a call made while the run computes (synchronously,
	 * from a host member it called) runs inside it.
	 */
	suspended = false;
	/** Count continuations across all active and nested host interactions. */
	hostContinuations = 0;
	/** Count host-provided data structures across nested procedures and callbacks. */
	dataStructs = 0;

	/** The wait in progress; null while the run computes. */
	waiting: Wait | null = null;
	/** Instructions, of this frame and its callers, that wait for a Promise. */
	private parks = 0;
	private waiters: (() => void)[] = [];
	/** Nested runs whose host member has not returned its Promise yet, innermost last. */
	private readonly nested: NestedRun[] = [];

	/**
	 * Awaits `p` with the run marked suspended. While it waits on its host (`open`), events of a
	 * form shown modally run inside the wait (`during`); the run goes on after the last of them,
	 * so they nest and never interleave.
	 */
	async park<T>(p: Promise<T>, open = false): Promise<T> {
		// The host answer that makes the instruction wait is usually known already (`answer`).
		const mine: Wait = { open, work: [] };
		this.waiting ??= mine;
		this.parks++;
		this.suspended = true;
		if (open) this.notify();
		try {
			return await p;
		} finally {
			while (mine.work.length > 0) await mine.work.shift();
			this.parks--;
			this.computes(mine);
		}
	}

	/**
	 * What a host answered. While it is awaited the run waits; what follows in the same instruction
	 * is computing again, so an event it raises, a default member it reads or a run its host starts
	 * joins the run, which waits for them and would never get to them in the queue. `see` looks at
	 * the value first.
	 */
	answer<T>(r: MaybePromise<T>, see?: (value: T) => T): MaybePromise<T> {
		if (!(r instanceof Promise)) return see ? see(r) : r;
		const started = this.waiting ? this.nested.pop() : undefined;
		// While a wait is known, `r` is what follows that one, or a host waiting for a nested run.
		if (this.waiting && !started) return see ? r.then(see) : r;
		const mine: Wait = { open: true, work: [] };
		if (started) started.host = mine;
		else this.waiting = mine;
		if (!started && this.parks > 0) {
			this.suspended = true;
			this.notify();
		}
		const given = (value: T): T => {
			this.guard.checkEnded();
			this.computes(mine);
			return see ? see(value) : value;
		};
		const failed = (error: unknown): never => {
			this.guard.checkEnded();
			this.computes(mine);
			throw error;
		};
		return r.then(
			(value) => (mine.work.length > 0 ? drained(mine).then(() => given(value)) : given(value)),
			(error: unknown) =>
				mine.work.length > 0 ? drained(mine).then(() => failed(error)) : failed(error),
		);
	}

	/** `answer` for a Promise the runtime waits on itself. */
	readonly awaits = <T>(p: Promise<T>): Promise<T> => this.answer(p) as Promise<T>;

	/** A run started by a host member runs inside this one; what is left of the member is a wait. */
	async nest<T>(p: Promise<T>): Promise<T> {
		const started: NestedRun = {};
		this.nested.push(started);
		try {
			return await p;
		} finally {
			const at = this.nested.indexOf(started);
			if (at >= 0) this.nested.splice(at, 1);
			if (started.host && !started.host.over) {
				this.waiting = started.host;
				this.suspended = true;
				this.notify();
			}
		}
	}

	private computes(done: Wait): void {
		done.over = true;
		if (this.waiting === done) this.waiting = null;
		this.suspended = false;
		// The host may have swallowed what ended a handler: it ends the run all the same.
		if (done.failure) throw done.failure.error;
	}

	/**
	 * Runs work (an event handler, a call back from the host) inside the open wait of the run. An
	 * error it leaves with ends the run when `fatal` says so, whatever the host does with it.
	 */
	during<T>(
		work: (run: RunContext) => MaybePromise<T>,
		fatal: (error: unknown) => boolean = () => true,
	): Promise<T> {
		const wait = this.waiting as Wait;
		this.waiting = null;
		this.suspended = false;
		const job = (async () => work(this))();
		const settled = job
			.catch((error: unknown) => {
				if (fatal(error)) wait.failure ??= { error };
			})
			.then(() => {
				this.waiting = wait;
				this.suspended = true;
				this.notify();
			});
		wait.work.push(settled);
		return settled.then(() => job);
	}

	/** True when `during` may be called now. */
	get receptive(): boolean {
		return this.suspended && this.waiting?.open === true;
	}

	/** Settles when the run next waits on its host, or ends. */
	nextWait(): Promise<void> {
		return new Promise((resolve) => this.waiters.push(resolve));
	}

	notify(): void {
		const { waiters } = this;
		this.waiters = [];
		for (const w of waiters) w();
	}

	constructor(
		readonly session: VbaSession,
		readonly guard: LimitGuard,
		readonly services: Services,
	) {}

	/** Queues an object to be checked when the current statement ends. */
	queue(o: Terminable): void {
		this.terminations.push(o, this.guard.depth, this.releasing);
	}
}
