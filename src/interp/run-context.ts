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

interface Park {
	readonly open: boolean;
	readonly work: Promise<void>[];
	failure?: { readonly error: unknown };
}

export class RunContext {
	debugger: RunDebugger | undefined;
	/** Objects to check for Class_Terminate at the end of the statement that dropped them. */
	readonly terminations = new TerminationQueue<Terminable>();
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

	/** The wait in progress. Null while the run computes at its own level, or for the debugger. */
	parked: Park | null = null;
	private waiters: (() => void)[] = [];

	/**
	 * Awaits `p` with the run marked suspended. While it waits on its host (`open`), events of a
	 * form shown modally run inside the wait (`during`); the run goes on after the last of them,
	 * so they nest and never interleave.
	 */
	async park<T>(p: Promise<T>, open = false): Promise<T> {
		const outer = this.parked;
		const mine: Park = { open, work: [] };
		this.parked = mine;
		this.suspended = true;
		if (open) this.notify();
		try {
			return await p;
		} finally {
			while (mine.work.length > 0) await mine.work.shift();
			this.parked = outer;
			this.suspended = false;
			// The host may have swallowed what ended a handler: it ends the run all the same.
			if (mine.failure) throw mine.failure.error;
		}
	}

	/** Runs an event handler inside the open wait of the run. */
	during<T>(work: (run: RunContext) => MaybePromise<T>): Promise<T> {
		const park = this.parked as Park;
		this.suspended = false;
		const job = (async () => work(this))();
		const settled = job
			.catch((error: unknown) => {
				park.failure ??= { error };
			})
			.then(() => {
				this.suspended = true;
				this.notify();
			});
		park.work.push(settled);
		return settled.then(() => job);
	}

	/** True when `during` may be called now. */
	get receptive(): boolean {
		return this.suspended && this.parked?.open === true;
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
		this.terminations.push(o, this.guard.depth);
	}
}
