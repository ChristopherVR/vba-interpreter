// The executor contract: what a host (ooxml-core's VBA area, a Worker, a test) codes against, and
// what both VBA executors implement. The tree-walking interpreter (`createInterpreter`,
// `vba-interpreter/interp`) and the VBA-to-JavaScript compiler (`compileProgram`, private
// `vba-to-js`) are both a `CompileVba`; they share the `lang` AST, the `runtime` values and host
// object protocol, and the conformance corpus (`src/conformance/`). This file holds the types,
// the default limits and two small helpers.
import type { ModuleKind, ProcedureInfo, VbaDiagnostic } from '../lang/index';
import type {
	DebugSink,
	Ref,
	Value,
	VbaLimits,
	VbaLocale,
	VbaObject,
	VbaPlatform,
	VbaUi,
} from '../runtime/index';
import { DEFAULT_LIMITS } from '../runtime/limits';

/** One module of a project, as source text (a decompressed module stream or an exported file). */
export interface VbaSourceModule {
	/** The module name (`Module1`, `ThisWorkbook`, `Class1`); `VB_Name` in the source is ignored. */
	readonly name: string;
	/** Standard, class or document module (form modules run as class code). */
	readonly kind: ModuleKind;
	/** The module's source text, with or without its `Attribute` lines. */
	readonly source: string;
	/** Opt into plain Basic object assignments, Option VBASupport 0 and Option Compatible. */
	readonly basic?: boolean;
}

/**
 * The session a run uses: everything outside the program that VBA's library reads. Missing fields
 * take safe defaults: no UI (MsgBox and InputBox raise error 445), Debug.Print discarded, en-US,
 * the real clock, no environment variables, project name "VBAProject".
 */
export interface VbaSessionOptions {
	/** Shows `MsgBox` and `InputBox`; without it both raise error 445. */
	readonly ui: VbaUi;
	/** Receives `Debug.Print` lines and failed `Debug.Assert`s. */
	readonly debug: DebugSink;
	/** Regional settings for conversions, `Format`, dates and `Option Compare Text`. */
	readonly locale: VbaLocale;
	/** The current instant, read by `Now`, `Date`, `Time` and `Timer`. */
	readonly clock: () => Date;
	/**
	 * The program's time zone: minutes east of UTC at an instant. The machine's zone by default.
	 */
	readonly utcOffset: (at: Date) => number;
	/** Answers `Environ(name)`; undefined reads as an empty string. */
	readonly environ: (name: string) => string | undefined;
	/** The `NAME=value` entries `Environ(n)` counts through. */
	readonly environList: () => readonly string[];
	/** What `Command()` returns; an empty string by default. */
	readonly commandLine: string;
	/** The project name, the default `Err.Source`. */
	readonly projectName: string;
	/**
	 * What the program may reach: files, environment variables, the clock and the classes
	 * `CreateObject` makes (`nodePlatform` of `vba-interpreter/node`, `browserPlatform` of
	 * `vba-interpreter/browser`, or a host's own). Default: the sandbox, with none of them.
	 * `environ` and `clock` above take precedence over the platform's.
	 */
	readonly platform: VbaPlatform;
}

/**
 * Execution bounds on top of the runtime's allocation limits. Every run (and every host callback,
 * see `VbaProgram`) gets the whole budget. `maxCallDepth` (error 28 beyond it) defaults to 1000
 * here, under the runtime's 2000: an interpreter frame takes several JavaScript frames, and Node's
 * default stack holds about 900 of them. An executor also reports a JavaScript stack overflow as
 * error 28, so a deep recursion on a small stack ends the same way, only earlier.
 */
export interface VbaExecLimits extends VbaLimits {
	/** Most statements (and loop iterations) one run may execute. */
	readonly maxSteps: number;
	/**
	 * Wall-clock budget of one run, in milliseconds. Checked every few milliseconds and after
	 * every big runtime operation, so a run overshoots it by about one operation at most.
	 */
	readonly maxMillis: number;
}

/** The default limits: the runtime's `DEFAULT_LIMITS`, 50 million steps and 30 seconds. */
export const DEFAULT_EXEC_LIMITS: VbaExecLimits = Object.freeze({
	...DEFAULT_LIMITS,
	maxCallDepth: 1_000,
	maxSteps: 50_000_000,
	maxMillis: 30_000,
});

/** Everything a `CompileVba` needs: the source, the host's objects, the session and limits. */
export interface VbaProgramOptions {
	/** The project's modules, as source text. */
	readonly modules: readonly VbaSourceModule[];
	/** Host objects by name (`Application`, `ThisWorkbook`, `Sheet1`): readable from every module. */
	readonly globals?: Readonly<Record<string, VbaObject>>;
	/**
	 * An object whose members resolve as unqualified names (Excel's `Range("A1")`, `Cells`,
	 * `ActiveSheet`). Names declared in the project or VBA's library come first; an undeclared name
	 * is looked up on this object at run time (error 438 there means an undeclared variable).
	 */
	readonly globalObject?: VbaObject;
	/**
	 * Document module name -> the host object it extends (`ThisWorkbook` -> the Workbook). In that
	 * module `Me` is the host object and its members resolve as unqualified names before the
	 * `globalObject`'s, and its public procedures are reachable as `ThisWorkbook.Foo`.
	 */
	readonly documentObjects?: Readonly<Record<string, VbaObject>>;
	/** The UI, debug sink, locale, clock and environment; missing fields take safe defaults. */
	readonly session?: Partial<VbaSessionOptions>;
	/** Overrides of `DEFAULT_EXEC_LIMITS`. */
	readonly limits?: Partial<VbaExecLimits>;
	/** `#Const` values for conditional compilation, merged over the lang defaults. */
	readonly constants?: Readonly<Record<string, number | string | boolean>>;
	/**
	 * Cancels every run of the program: a running macro stops with status `cancel`. A loop that
	 * never waits on its host sees the signal only when it yields (`yieldMillis`); use
	 * `isCancelled` to stop it at once from another thread.
	 */
	readonly signal?: AbortSignal;
	/**
	 * Read synchronously every few milliseconds while a run computes: return true to cancel it.
	 * For a host whose controller is on another thread (`() => Atomics.load(flags, 0) !== 0`).
	 * The hard stop for a runaway macro is still the host's `Worker.terminate()`.
	 */
	readonly isCancelled?: () => boolean;
	/**
	 * A run that computes this long without waiting yields to the event loop once (so timers,
	 * messages and an AbortSignal of the same thread are seen). 0 never yields. Default 100.
	 */
	readonly yieldMillis?: number;
}

/**
 * A compile error or warning, with the module it was found in. `code` is a parser code
 * (`VbaDiagnostic['code']`) or a binder code (`SemanticDiagnosticCode` of vba-interpreter/semantic).
 */
export interface VbaProgramDiagnostic extends Omit<VbaDiagnostic, 'code'> {
	/** The parser or binder code, for example `variable-not-defined`. */
	readonly code: string;
	/** The name of the module the diagnostic was found in. */
	readonly module: string;
}

/** A procedure of the project, as the Macros dialog and `run` see it. */
export interface VbaProcedure extends ProcedureInfo {
	/** The name of the module that declares the procedure. */
	readonly module: string;
	/** The kind of that module. */
	readonly moduleKind: ModuleKind;
	/**
	 * False when the procedure's module, or a module whose procedures it calls, has compile
	 * errors: running it gives status `compile` (VBA compiles a module when it is first used).
	 */
	readonly canRun: boolean;
}

/** One procedure an error passed through, innermost first. */
export interface VbaStackFrame {
	/** The module of the procedure. */
	readonly module: string;
	/** The procedure's name. */
	readonly procedure: string;
	/** 1-based source line and column of the statement running in that procedure. */
	readonly line: number;
	/** 1-based source column of that statement. */
	readonly column: number;
}

/** An error that ended a run: a compile error or an unhandled run-time error. */
export interface VbaRunError {
	/** The VBA error number (`Err.Number`); 0 for a compile error, which has none. */
	readonly number: number;
	/** `Err.Description`, or the compile error's message. */
	readonly description: string;
	/** `Err.Source`. */
	readonly source?: string;
	/** Where the error was raised (the innermost entry of `stack`), when known. */
	readonly module?: string;
	/** The procedure where the error was raised, when known. */
	readonly procedure?: string;
	/** The 1-based source line where the error was raised, when known. */
	readonly line?: number;
	/** The 1-based source column where the error was raised, when known. */
	readonly column?: number;
	/** The procedures the error left, innermost first, at most 64 (empty for a compile error). */
	readonly stack?: readonly VbaStackFrame[];
}

/**
 * How a run ended:
 * - `completed`: the procedure returned;
 * - `end`: an `End` statement (every module variable is reset; no Class_Terminate runs, as in
 *   Office);
 * - `stop`: a `Stop` statement without a debugger, or a debugger stop command;
 * - `compile`: the procedure cannot run because of a compile error (`error`);
 * - `runtime`: an unhandled run-time error (`error`), including error 28 at the call depth limit;
 * - `limit`: the step or time budget ran out (`message`);
 * - `cancel`: the signal or `isCancelled` stopped it (`message`).
 */
export type VbaRunStatus =
	| 'completed'
	| 'end'
	| 'stop'
	| 'compile'
	| 'runtime'
	| 'limit'
	| 'cancel';

/** How a `run`, `fireEvent` or host callback ended. */
export interface VbaRunResult {
	/** How the run ended. */
	readonly status: VbaRunStatus;
	/** True for `completed`, `end` and `stop`. */
	readonly ok: boolean;
	/** A Function's or Property Get's result (`completed` only; absent for a Sub). */
	readonly value?: Value;
	/** For `compile` and `runtime`. */
	readonly error?: VbaRunError;
	/** For `limit` and `cancel`: what ran out or who cancelled. */
	readonly message?: string;
	/** Step attempts, including the final check when a limit prevents execution. */
	readonly steps?: number;
}

/**
 * What a host receives when it calls a member of an object the program made (a class instance it
 * kept, a WithEvents handler it fired) outside a run and the call fails: an Error whose `result`
 * says how. Inside a run, the program's own errors reach the host as `VbaRuntimeError`s.
 */
export interface VbaCallbackError extends Error {
	/** How the failed callback ended. */
	readonly result: VbaRunResult;
}

/**
 * A compiled VBA project, ready to run its procedures and event handlers. Module variables live
 * as long as the program, so successive runs share them. Not here yet: an Immediate-window
 * `evaluate`/`execute` of a statement typed against the running project (it needs a binder for
 * one statement in a chosen scope); hosts run a generated module instead.
 */
export interface VbaProgram {
	/** Compile errors in VBA's wording. A module with errors (or that uses one) cannot run. */
	readonly diagnostics: readonly VbaProgramDiagnostic[];
	/** True while a run or a host callback is in progress. */
	readonly isRunning: boolean;
	/** Every procedure of every module; filter on `isMacro` for the Macros dialog. */
	procedures(): VbaProcedure[];
	/**
	 * Runs a procedure: `Module1.Foo` or an unambiguous `Foo` (`Sheet1.Foo` for a document
	 * module). Arguments are passed ByVal. Module variables keep their values between runs, as in
	 * VBA, until `End`, `reset` or `dispose`.
	 *
	 * Runs, events and host callbacks are serialised: one waits for the one in progress. A call
	 * made while a run computes (synchronously, from a host member the macro called, as
	 * `Application.Run` or an event the host raises at once) runs inside that run instead.
	 *
	 * Objects the program made (class instances, WithEvents handlers) can be called by the host
	 * at any time through the host object protocol, under the same rule: inside the computing
	 * run, else as a run of its own with the same limits, cancel and queue, whose failure reaches
	 * the host as a `VbaCallbackError`. While a run waits on its host (a member returned a
	 * Promise), a call into the program queues behind it. A host member that awaits something
	 * before it calls back into the program would wait for itself: it uses
	 * {@link VbaReentrantProgram.reentry}, unless the platform has an `asyncContext`
	 * (`nodePlatform` does), which recognises the call.
	 */
	run(name: string, args?: readonly Value[]): Promise<VbaRunResult>;
	/**
	 * Runs a document module's event handler: `fireEvent('ThisWorkbook', 'Open', [])` runs
	 * `Workbook_Open` (the prefix is the host object's `typeName()`). `args` are references, so a
	 * handler can set `Cancel = True` (`refsOf` makes them). A missing handler is not an error.
	 */
	fireEvent(objectName: string, event: string, args: readonly Ref[]): Promise<VbaRunResult>;
	/**
	 * The VBE's Reset: module variables and Static locals back to their initial values, default
	 * instances dropped, WithEvents disconnected. Waits for the run in progress. Called by a
	 * host member of that run (see {@link VbaReentrantProgram.reentry}), it answers at once and
	 * the reset follows when the run has ended.
	 */
	reset(): Promise<void>;
	/**
	 * Resets and disconnects everything. A run in progress ends with status `cancel` at its next
	 * statement, or at once when it waits on its host. Later calls fail with error 51.
	 */
	dispose(): void;
}

/** Runs `work` inside the run that {@link VbaReentrantProgram.reentry} was called in. */
export type VbaReenter = <T>(work: () => T | Promise<T>) => Promise<T>;

/** A program that a host member can call back into after it awaited something. */
export interface VbaReentrantProgram extends VbaProgram {
	/**
	 * Remembers the run that is computing, for a host member that awaits something and then calls
	 * back into the program. Take it before the first `await`; what the function it returns runs
	 * (`run`, `fireEvent`, a member of a program object) then belongs to that run and its limits:
	 *
	 *     const reenter = program.reentry();
	 *     await somethingSlow();
	 *     await reenter(() => program.run('Module1.Refresh'));
	 *
	 * An error of the work reaches the member; `End`, `Stop`, a limit or a cancel that leaves the
	 * work also ends the run. Once the run is over the function rejects with a
	 * {@link VbaCallbackError} (status `cancel`). Taken outside a run, it only calls `work`.
	 */
	reentry(): VbaReenter;
}

/** Builds a runnable program from source modules (the interpreter's `createInterpreter`). */
export type CompileVba = (options: VbaProgramOptions) => VbaProgram;

/** References for `fireEvent`: read `refs[i].get()` after the handler to see what it set. */
export function refsOf(values: readonly Value[]): Ref[] {
	return values.map((initial) => {
		let value = initial;
		return {
			get: () => value,
			set: (v: Value) => {
				value = v;
			},
		};
	});
}
