// The executor contract: what a host (ooxml-core's VBA area, a Worker, a test) codes against, and
// what both VBA executors implement. The tree-walking interpreter (`createInterpreter`,
// `vba-interpreter/interp`) and the VBA-to-JavaScript compiler (`compileProgram`, private
// `vba-to-js`) are both a `CompileVba`; they share the `lang` AST, the `runtime` values and host
// object protocol, and the conformance corpus (`src/conformance/`). This file holds types and
// default values only.
import type { ModuleKind, ProcedureInfo, VbaDiagnostic } from '../lang/index';
import type {
	DebugSink,
	Ref,
	Value,
	VbaLimits,
	VbaLocale,
	VbaObject,
	VbaUi,
} from '../runtime/index';
import { DEFAULT_LIMITS } from '../runtime/limits';

/** One module of a project, as source text (a decompressed module stream or an exported file). */
export interface VbaSourceModule {
	/** The module name (`Module1`, `ThisWorkbook`, `Class1`); `VB_Name` in the source is ignored. */
	readonly name: string;
	readonly kind: ModuleKind;
	readonly source: string;
}

/**
 * The session a run uses: everything outside the program that VBA's library reads. Missing fields
 * take safe defaults: no UI (MsgBox and InputBox raise error 445), Debug.Print discarded, en-US,
 * the real clock, no environment variables, project name "VBAProject".
 */
export interface VbaSessionOptions {
	readonly ui: VbaUi;
	readonly debug: DebugSink;
	readonly locale: VbaLocale;
	readonly clock: () => Date;
	readonly environ: (name: string) => string | undefined;
	readonly projectName: string;
}

/** Execution bounds on top of the runtime's allocation limits. */
export interface VbaExecLimits extends VbaLimits {
	/** Most statements (and loop iterations) one `run` or `fireEvent` may execute. */
	readonly maxSteps: number;
	/** Wall-clock budget of one `run` or `fireEvent`, in milliseconds. */
	readonly maxMillis: number;
}

export const DEFAULT_EXEC_LIMITS: VbaExecLimits = Object.freeze({
	...DEFAULT_LIMITS,
	maxCallDepth: 1_000,
	maxSteps: 50_000_000,
	maxMillis: 30_000,
});

export interface VbaProgramOptions {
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
	readonly session?: Partial<VbaSessionOptions>;
	readonly limits?: Partial<VbaExecLimits>;
	/** `#Const` values for conditional compilation, merged over the lang defaults. */
	readonly constants?: Readonly<Record<string, number | string | boolean>>;
	/** Cancels every run of the program: a running macro stops with `aborted: 'cancel'`. */
	readonly signal?: AbortSignal;
}

/**
 * A compile error or warning, with the module it was found in. `code` is a parser code
 * (`VbaDiagnostic['code']`) or a binder code (`SemanticDiagnosticCode` of vba-interpreter/semantic).
 */
export interface VbaProgramDiagnostic extends Omit<VbaDiagnostic, 'code'> {
	readonly code: string;
	readonly module: string;
}

/** A procedure of the project, as the Macros dialog and `run` see it. */
export interface VbaProcedure extends ProcedureInfo {
	readonly module: string;
	readonly moduleKind: ModuleKind;
}

export interface VbaRunError {
	readonly number: number;
	readonly description: string;
	/** `Err.Source`. */
	readonly source?: string;
	/** The module and 1-based source line of the statement that raised it, when known. */
	readonly module?: string;
	readonly line?: number;
}

export interface VbaRunResult {
	/** False when the run ended with an unhandled error or a limit or cancel abort. */
	readonly ok: boolean;
	/** A Function's or Property Get's result (absent for a Sub). */
	readonly value?: Value;
	readonly error?: VbaRunError;
	/**
	 * Why the run stopped early: `limit` (steps, time, call depth or allocation), `cancel` (the
	 * signal), `end` (an `End` statement, which also resets every module variable; `ok` stays true),
	 * `stop` (a `Stop` statement: there is no debugger, so the run halts; `ok` stays true).
	 */
	readonly aborted?: 'limit' | 'cancel' | 'end' | 'stop';
	/** Statements executed, for diagnostics and benchmarks. */
	readonly steps?: number;
}

export interface VbaProgram {
	/** Compile errors in VBA's wording. A module with errors cannot run (as in the VBA editor). */
	readonly diagnostics: readonly VbaProgramDiagnostic[];
	/** Every procedure of every module; filter on `isMacro` for the Macros dialog. */
	procedures(): VbaProcedure[];
	/**
	 * Runs a procedure: `Module1.Foo` or an unambiguous `Foo`. Arguments are passed ByVal. Module
	 * variables keep their values between runs, as in VBA, until `End` or `dispose`.
	 */
	run(name: string, args?: readonly Value[]): Promise<VbaRunResult>;
	/**
	 * Runs a document module's event handler: `fireEvent('ThisWorkbook', 'Open', [])` runs
	 * `Workbook_Open` (the prefix is the host object's `typeName()`). `args` are references, so a
	 * handler can set `Cancel = True`. A missing handler is not an error.
	 */
	fireEvent(objectName: string, event: string, args: readonly Ref[]): Promise<VbaRunResult>;
	/** Disconnects event sinks and drops module state. Later calls fail with error 51. */
	dispose(): void;
}

/** Builds a runnable program from source modules (the interpreter's `createInterpreter`). */
export type CompileVba = (options: VbaProgramOptions) => VbaProgram;
