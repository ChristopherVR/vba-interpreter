// The `Err` object ([MS-VBAL] 6.1.3.2). One per running session; executors hand it to user code as
// `Err` and update it when an `On Error` handler traps an error.
import { VbaAbort, VbaRuntimeError, errorMessage, toVbaError } from './errors';

export class ErrObject {
	number = 0;
	description = '';
	source = '';
	helpFile = '';
	helpContext = 0;
	/** Win32 errors from `Declare`d DLL calls; always 0 here (DLL calls are not supported). */
	lastDllError = 0;

	/** @param projectName the default `Source` of errors user code raises. */
	constructor(readonly projectName = 'VBAProject') {}

	/** `Err.Clear`: also what `Resume`, `On Error`, `Exit Sub/Function/Property` do. */
	clear(): void {
		this.number = 0;
		this.description = '';
		this.source = '';
		this.helpFile = '';
		this.helpContext = 0;
		this.lastDllError = 0;
	}

	/**
	 * `Err.Raise`. An omitted argument keeps the Err property set before the call (as documented),
	 * else falls back to the standard message and the project name. Always throws.
	 */
	raise(
		number: number,
		source?: string,
		description?: string,
		helpFile?: string,
		helpContext?: number,
	): never {
		if (!Number.isFinite(number) || number === 0 || Math.abs(number) > 2_147_483_647) {
			throw new VbaRuntimeError(5);
		}
		const n = Math.trunc(number);
		const keep = this.number === n;
		const error = new VbaRuntimeError(
			n,
			description ?? (keep && this.description ? this.description : errorMessage(n)),
			source ?? (keep && this.source ? this.source : this.projectName),
			helpFile ?? (keep ? this.helpFile : ''),
			helpContext ?? (keep ? this.helpContext : 0),
		);
		this.fill(error);
		throw error;
	}

	/**
	 * Records an error an `On Error` handler trapped and returns it. A `VbaAbort` (or anything
	 * else `On Error` must not catch) is rethrown.
	 */
	capture(e: unknown): VbaRuntimeError {
		const error = toVbaError(e);
		if (error instanceof VbaAbort) throw error;
		this.fill(error);
		if (!this.source) this.source = this.projectName;
		return error;
	}

	/** The error to rethrow from a handler that does not resume (re-raises the current Err). */
	current(): VbaRuntimeError {
		return new VbaRuntimeError(
			this.number,
			this.description,
			this.source,
			this.helpFile,
			this.helpContext,
		);
	}

	private fill(error: VbaRuntimeError): void {
		this.number = error.number;
		this.description = error.description;
		this.source = error.source;
		this.helpFile = error.helpFile;
		this.helpContext = error.helpContext;
	}
}

/**
 * The `On Error` state of one procedure activation, kept by the executor in its frame. The runtime
 * only defines the shape and the transitions; the executor decides where to jump.
 *
 * - `mode` is `'goto0'` (errors propagate), `'next'` (`On Error Resume Next`) or `'label'`.
 * - `handling` is true while a handler runs: an error raised then propagates to the caller
 *   (VBA does not re-enter an active handler), and `Resume` ends it.
 */
export interface OnErrorState {
	mode: 'goto0' | 'next' | 'label';
	label: string | undefined;
	handling: boolean;
}

export const onErrorState = (): OnErrorState => ({
	mode: 'goto0',
	label: undefined,
	handling: false,
});

/**
 * What an executor does with an error thrown at a statement, given the frame's state:
 * `'next'` continue with the next statement, `'handler'` jump to the label, `'propagate'` rethrow.
 * Records the error in `err` when it is trapped.
 */
export function onError(
	state: OnErrorState,
	err: ErrObject,
	e: unknown,
): 'next' | 'handler' | 'propagate' {
	if (e instanceof VbaAbort) return 'propagate';
	if (state.handling || state.mode === 'goto0') return 'propagate';
	err.capture(e);
	if (state.mode === 'next') return 'next';
	state.handling = true;
	return 'handler';
}

/** `Resume`, `Resume Next` or `Resume label`: leaves the handler and clears Err. */
export function resume(state: OnErrorState, err: ErrObject): void {
	if (!state.handling) throw new VbaRuntimeError(20);
	state.handling = false;
	err.clear();
}
