// Control signals that unwind the interpreter's JavaScript stack and that `On Error` never traps:
// the runtime's `VbaAbort` (End, limits, cancel) and `Stop`, which halts the run because there is
// no debugger to break into.
import { VbaAbort } from '../runtime/index';

/** `Stop`: the run halts with `aborted: 'stop'`. */
export class StopSignal extends Error {
	override readonly name = 'StopSignal';
	constructor() {
		super('Stop statement');
	}
}

/** False for what `On Error` must let through. */
export const isTrappable = (e: unknown): boolean =>
	!(e instanceof VbaAbort) && !(e instanceof StopSignal);
