// How a run's ending becomes a `VbaRunResult`, shared by every executor so they report the same
// status, error and step count for the same ending.
import { VbaAbort, VbaRuntimeError, toVbaError, type Value } from '../runtime/index';
import type { VbaProgramDiagnostic, VbaRunError, VbaRunResult, VbaStackFrame } from './contract';

/** `Stop` without a debugger or the debugger stop command halts the run. On Error never traps it. */
export class VbaStop extends Error {
	override readonly name = 'VbaStop';
	constructor() {
		super('Stop statement');
	}
}

/**
 * A procedure of a module with a compile error was reached (VBA compiles a module when it is first
 * used): the run ends with status `compile`. On Error never traps it.
 */
export class VbaCompileError extends Error {
	override readonly name = 'VbaCompileError';
	constructor(readonly diagnostic: VbaProgramDiagnostic) {
		super(diagnostic.message);
	}
}

/** False for what `On Error` must let through: `End`, limits, cancel, `Stop`, compile errors. */
export const isTrappable = (e: unknown): boolean =>
	!(e instanceof VbaAbort) && !(e instanceof VbaStop) && !(e instanceof VbaCompileError);

/** What the executor knows about the run that ended. */
export interface RunFacts {
	/** Statements executed (the `LimitGuard`'s count). */
	readonly steps: number;
	/** `Err.Source` when the error has none. */
	readonly projectName: string;
	/** The procedures the error left, innermost first. */
	readonly stack?: readonly VbaStackFrame[] | undefined;
}

/** The result of a run that returned (`value` is a Function's result, if any). */
export function completed(value: Value | undefined, steps: number): VbaRunResult {
	return { status: 'completed', ok: true, ...(value !== undefined ? { value } : {}), steps };
}

/** The result of a run that ended by throwing `e`. */
export function outcomeOf(e: unknown, facts: RunFacts): VbaRunResult {
	const steps = facts.steps;
	if (e instanceof VbaStop) return { status: 'stop', ok: true, steps };
	if (e instanceof VbaCompileError) return { ...compileFailure(e.diagnostic), steps };
	const err = e instanceof VbaAbort ? e : toVbaError(e);
	if (err instanceof VbaAbort) {
		switch (err.reason) {
			case 'end':
				return { status: 'end', ok: true, steps };
			case 'limit':
			case 'cancel':
				return { status: err.reason, ok: false, message: err.message, steps };
			default:
				// An executor fault (a Promise where none may be): reported as error 51.
				return runtimeFailure(new VbaRuntimeError(51, err.message), facts);
		}
	}
	return runtimeFailure(err, facts);
}

/** At most this many procedures are listed in an error's stack (the innermost ones). */
export const MAX_STACK_FRAMES = 64;

function runtimeFailure(err: VbaRuntimeError, facts: RunFacts): VbaRunResult {
	const stack = (facts.stack ?? []).slice(0, MAX_STACK_FRAMES);
	const at = stack[0];
	const error: VbaRunError = {
		number: err.number,
		description: err.description,
		source: err.source || facts.projectName,
		...(at ? { module: at.module, procedure: at.procedure, line: at.line, column: at.column } : {}),
		stack,
	};
	return { status: 'runtime', ok: false, error, steps: facts.steps };
}

/** The result of running a procedure that cannot run because of a compile error. */
export function compileFailure(d: VbaProgramDiagnostic): VbaRunResult {
	return {
		status: 'compile',
		ok: false,
		error: {
			number: 0,
			description: `Compile error: ${d.message}`,
			module: d.module,
			line: d.span.start.line,
			column: d.span.start.column,
			stack: [],
		},
		steps: 0,
	};
}

/** A failure before anything ran (an unknown procedure, a disposed program). */
export function notRun(number: number, description: string): VbaRunResult {
	return { status: 'runtime', ok: false, error: { number, description, stack: [] }, steps: 0 };
}

/** The Error a host receives when its call into a program object fails outside a run. */
export class VbaCallbackFailure extends Error {
	override readonly name = 'VbaCallbackFailure';
	constructor(readonly result: VbaRunResult) {
		super(result.error?.description ?? result.message ?? result.status);
	}
}
