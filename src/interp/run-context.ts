// What one `run` or `fireEvent` shares across its frames: the session, the limit guard, the
// interpreter's services, the objects waiting for Class_Terminate, and where errors came from.
import type { VbaSession } from '../runtime/index';
import type { LimitGuard } from './limits';
import type { Services } from './services';

export interface ErrorOrigin {
	readonly module: string;
	readonly line: number;
}

/** An object whose last counted reference went (or a new one nobody holds yet). */
export interface Terminable {
	terminate(run: RunContext): unknown;
}

export class RunContext {
	/**
	 * Objects to check for Class_Terminate at the end of the current statement, with the call depth
	 * that queued them: a statement only collects what its own frame (or a callee) queued, so a
	 * temporary passed to a procedure lives until the caller's statement ends.
	 */
	readonly terminations: { readonly o: Terminable; readonly depth: number }[] = [];
	/** Where each unhandled error was first raised. */
	readonly origins = new WeakMap<object, ErrorOrigin>();

	constructor(
		readonly session: VbaSession,
		readonly guard: LimitGuard,
		readonly services: Services,
	) {}

	/** Queues an object to be checked when the current statement ends. */
	queue(o: Terminable): void {
		this.terminations.push({ o, depth: this.guard.depth });
	}
}
