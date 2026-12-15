// What one `run` or `fireEvent` shares across its frames: the session, the limit guard, the
// interpreter's services, the objects waiting for Class_Terminate, and where errors came from.
import type { VbaStackFrame } from '../exec/contract';
import { TerminationQueue, type VbaSession } from '../runtime/index';
import type { LimitGuard } from '../exec/limit-guard';
import { RunDebugger } from './debugger';
import type { Services } from './services';

/** An object whose last counted reference went (or a new one nobody holds yet). */
export interface Terminable {
	terminate(run: RunContext): unknown;
}

export class RunContext {
	readonly debugger?: RunDebugger;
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

	/** Awaits `p` with the run marked suspended. */
	async park<T>(p: Promise<T>): Promise<T> {
		this.suspended = true;
		try {
			return await p;
		} finally {
			this.suspended = false;
		}
	}

	constructor(
		readonly session: VbaSession,
		readonly guard: LimitGuard,
		readonly services: Services,
	) {
		if (services.host.debugger) this.debugger = new RunDebugger(services.host.debugger, this);
	}

	/** Queues an object to be checked when the current statement ends. */
	queue(o: Terminable): void {
		this.terminations.push(o, this.guard.depth);
	}
}
