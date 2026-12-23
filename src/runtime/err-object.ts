// The `Err` object ([MS-VBAL] 6.1.3.2). One per running session; executors hand it to user code as
// `Err` and update it when an `On Error` handler traps an error.
//
// Err.Raise follows what Office does (office-capture/expected/review.json): the number is read as a
// Long (half to even), must be 1 to 65535 or negative (an HRESULT, see hresult.ts), and an omitted
// Source, Description or HelpFile keeps the one Err already holds, whatever its number, until
// Err.Clear. HelpFile and HelpContext are Visual Basic's own for any error that names none
// (conformance case err_help). When Err.Raise itself fails (a bad number, a Null argument) Err gets that error with
// its standard message.
import { toLng, toStr } from './coerce';
import { DEFAULT_ENV, type VbaEnv } from './env';
import {
	HELP_FILE,
	VbaAbort,
	VbaRuntimeError,
	errorMessage,
	helpContextOf,
	toVbaError,
} from './errors';
import { automationMessage, vbaNumberOf } from './hresult';
import { given, type Value } from './value';

/**
 * VBA's `Err` object ([MS-VBAL] 6.1.3.2): one per session, read and written by user code and
 * updated by the executor when an `On Error` handler traps an error. `Raise` follows Office: the
 * number is read as a Long and must be 1 to 65535 or negative (an HRESULT), otherwise error 5 is
 * recorded instead; an omitted Source, Description or HelpFile keeps the one Err already holds
 * until `Clear`.
 */
export class ErrObject {
	/** `Err.Number`: setting it changes nothing else. */
	number = 0;
	/** `Err.HelpContext`. */
	helpContext = 0;
	/** Win32 errors from `Declare`d DLL calls; always 0 here (DLL calls are not supported). */
	lastDllError = 0;
	// Undefined until set (by user code, a trapped error or Err.Raise); Err.Clear unsets them.
	private desc: string | undefined;
	private src: string | undefined;
	private file: string | undefined;
	/** The error the last Err.Raise threw, so trapping it does not record it twice. */
	private raised: VbaRuntimeError | undefined;

	/** @param projectName the default `Source` of errors user code raises. */
	constructor(readonly projectName = 'VBAProject') {}

	/** `Err.Description`; empty until set by user code, a trapped error or `Raise`. */
	get description(): string {
		return this.desc ?? '';
	}
	/** Sets `Err.Description`. */
	set description(text: string) {
		this.desc = text;
	}
	/** `Err.Source`; empty until set by user code, a trapped error or `Raise`. */
	get source(): string {
		return this.src ?? '';
	}
	/** Sets `Err.Source`. */
	set source(text: string) {
		this.src = text;
	}
	/** `Err.HelpFile`; empty until set by user code, a trapped error or `Raise`. */
	get helpFile(): string {
		return this.file ?? '';
	}
	/** Sets `Err.HelpFile`. */
	set helpFile(text: string) {
		this.file = text;
	}

	/**
	 * The current state, to put back with the returned function (an executor that swallows an
	 * error, such as one leaving Class_Terminate, leaves Err as the interrupted code had it).
	 */
	save(): () => void {
		const { number, desc, src, file, helpContext, lastDllError, raised } = this;
		return () => {
			Object.assign(this, { number, desc, src, file, helpContext, lastDllError, raised });
		};
	}

	/** `Err.Clear`: also what `Resume`, `On Error`, `Exit Sub/Function/Property` do. */
	clear(): void {
		this.number = 0;
		this.desc = undefined;
		this.src = undefined;
		this.file = undefined;
		this.helpContext = 0;
		this.lastDllError = 0;
	}

	/**
	 * `Err.Raise number, [source], [description], [helpfile], [helpcontext]`. Omitted arguments are
	 * `undefined` or `MISSING`. Always throws the error it records.
	 */
	raise(
		number: Value,
		source?: Value,
		description?: Value,
		helpFile?: Value,
		helpContext?: Value,
		env: VbaEnv = DEFAULT_ENV,
	): never {
		let error: VbaRuntimeError;
		try {
			error = this.build(number, source, description, helpFile, helpContext, env);
		} catch (e) {
			if (!(e instanceof VbaRuntimeError)) throw e;
			error = new VbaRuntimeError(e.number, undefined, this.projectName);
		}
		this.fill(error);
		this.raised = error;
		throw error;
	}

	private build(
		number: Value,
		source: Value | undefined,
		description: Value | undefined,
		helpFile: Value | undefined,
		helpContext: Value | undefined,
		env: VbaEnv,
	): VbaRuntimeError {
		const raw = toLng(number, env);
		if (raw === 0 || raw > 65_535) throw new VbaRuntimeError(5);
		const n = vbaNumberOf(raw);
		const text = (v: Value | undefined): string | undefined =>
			given(v) ? toStr(v, env) : undefined;
		const words =
			text(description) ?? this.desc ?? (n < 0 ? automationMessage(n) : errorMessage(n));
		const context = given(helpContext) ? toLng(helpContext, env) : this.helpContext;
		return new VbaRuntimeError(
			n,
			words,
			text(source) ?? this.src ?? this.projectName,
			text(helpFile) ?? this.file ?? HELP_FILE,
			context || helpContextOf(n, words),
		);
	}

	/**
	 * Records an error an `On Error` handler trapped and returns it. A `VbaAbort` (or anything
	 * else `On Error` must not catch) is rethrown.
	 */
	capture(e: unknown): VbaRuntimeError {
		// Err.Raise already recorded its own error, including an empty Source set on purpose.
		const raised = this.raised;
		if (raised && e === raised && this.number === raised.number) return raised;
		const error = toVbaError(e);
		if (error instanceof VbaAbort) throw error;
		this.fill(error);
		if (!this.src) this.src = this.projectName;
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
		this.desc = error.description;
		this.src = error.source;
		// An error with a context and no file was raised that way (`Err.Raise n, , , ""`).
		this.file = error.helpFile || (error.helpContext ? '' : HELP_FILE);
		this.helpContext = error.helpContext || helpContextOf(error.number, error.description);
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
	/** What the next error does: propagate, resume next, or jump to `label`. */
	mode: 'goto0' | 'next' | 'label';
	/** The handler label when `mode` is `'label'`, otherwise undefined. */
	label: string | undefined;
	/** True while an error handler runs, until `Resume` or `On Error GoTo -1` ends it. */
	handling: boolean;
}

/** The initial {@link OnErrorState} of a procedure activation: `On Error GoTo 0`, not handling. */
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

/**
 * An `On Error` statement: `goto0` (On Error GoTo 0), `next` (On Error Resume Next), `label`
 * (On Error GoTo label) or `reset` (On Error GoTo -1, which ends the active handler so a new
 * On Error takes effect inside it). Every form clears Err. Inside an active handler only `reset`
 * and `goto0` change what happens to the next error: until the handler ends, an error propagates
 * to the caller whatever the mode says, as observed in Office.
 */
export function setOnError(
	state: OnErrorState,
	err: ErrObject,
	target: 'goto0' | 'next' | 'label' | 'reset',
	label?: string,
): void {
	err.clear();
	if (target === 'reset') {
		state.handling = false;
		return;
	}
	state.mode = target;
	state.label = target === 'label' ? label : undefined;
}

/** `Resume`, `Resume Next` or `Resume label`: leaves the handler and clears Err. */
export function resume(state: OnErrorState, err: ErrObject): void {
	if (!state.handling) throw new VbaRuntimeError(20);
	state.handling = false;
	err.clear();
}
