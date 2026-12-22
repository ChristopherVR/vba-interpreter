// The interpreter as a `VbaProgram` (exec/contract.ts): binds the project once, then runs
// procedures and event handlers through the run scheduler, which turns each ending into a
// `VbaRunResult`.
import type {
	VbaExecLimits,
	VbaProcedure,
	VbaProgram,
	VbaProgramDiagnostic,
	VbaProgramOptions,
	VbaRunResult,
} from '../exec/contract';
import { DEFAULT_EXEC_LIMITS } from '../exec/contract';
import { normalizeDocumentObjects } from '../exec/host-scope';
import { compileFailure, notRun } from '../exec/outcome';
import { listProcedures } from '../lang/index';
import { createSession, type Ref, type Value, type VbaObject } from '../runtime/index';
import { bindProgram, type BoundProcedure, type BoundProgram } from '../semantic/index';
import { CompileGate } from '../exec/compile-gate';
import { DebugSettings, type InterpreterDebugger } from './debugger';
import { findDeclare } from './compile/declares';
import { DataStructs } from './objects/data-structs';
import { InterpreterCore } from './core';
import type { RunContext } from './run-context';
import type { RunScheduler } from './scheduler';
import type { HostEvent } from './services';
import { TempCell } from './storage';

const DEFAULT_YIELD_MILLIS = 100;

export interface InterpreterOptions extends VbaProgramOptions {
	/** Trusted hosts only. Never enable inspection for a protected project. */
	readonly debugger?: InterpreterDebugger;
	/** Document modules whose UserForm_Initialize should run on first use, once
	 * per reset. Each requires a document object of type UserForm. */
	readonly lazyUserForms?: readonly string[];
	/** Close a selected form after QueryClose accepts Unload. Return whether it
	 * was visible so the interpreter can raise Deactivate before dropping state. */
	readonly unloadUserForm?: (module: string, form: VbaObject) => boolean | Promise<boolean>;
	/** The object behind each instance of a form module (`kind: 'form'`): its members (`Show`,
	 * `Caption`, the controls) complete the instance's, and the events it raises run the module's
	 * handlers (`Click` runs UserForm_Click, `OK_Click` the handler of the control OK). Return
	 * undefined for a form that only runs as code. `form` is the instance itself. */
	readonly createUserForm?: (
		module: string,
		form: VbaObject,
	) => VbaObject | undefined | Promise<VbaObject | undefined>;
	/** Exact external type names available to plain Basic New. Each synchronous factory
	 * supplies a fresh data object. No host service or class discovery is performed. */
	readonly dataStructs?: Readonly<Record<string, () => VbaObject>>;
	/** Maximum data structure constructions per run. Defaults to 4096. */
	readonly maxDataStructs?: number;
	/** Consume pending document events after an async statement completes, before
	 * the next statement. The events share the caller's time and depth limits. */
	readonly takeHostEvents?: () => readonly HostEvent[];
}

class Interpreter implements VbaProgram {
	readonly supportsHostEventContinuation = true;
	readonly supportsDebugger = true;
	readonly diagnostics: readonly VbaProgramDiagnostic[];
	private readonly bound: BoundProgram;
	private readonly core: InterpreterCore;
	private readonly gate: CompileGate;

	constructor(options: InterpreterOptions) {
		const limits: VbaExecLimits = { ...DEFAULT_EXEC_LIMITS, ...options.limits };
		const dataStructs = new DataStructs(options.dataStructs, options.maxDataStructs);
		const documentObjects = normalizeDocumentObjects(options.documentObjects);
		const lazyUserForms = options.lazyUserForms ?? [];
		const selected = new Set(lazyUserForms.map((name) => name.toLowerCase()));
		this.bound = bindProgram(options.modules, {
			projectName: options.session?.projectName ?? 'VBAProject',
			userForms: options.modules.some(
				(m) =>
					m.kind === 'form' ||
					(m.kind === 'document' &&
						selected.has(m.name.toLowerCase()) &&
						documentObjects.has(m.name.toLowerCase())),
			),
			formObjects: options.createUserForm !== undefined,
			dataStructs: dataStructs.names(),
			declares: (lib, entry) =>
				findDeclare(options.session?.platform?.declares, lib, entry) !== undefined,
			...(options.constants ? { constants: options.constants } : {}),
			globals: [
				...Object.keys(options.globals ?? {}),
				...(options.modules.some((m) => m.kind === 'form') ? ['UserForms'] : []),
			],
			globalObject: options.globalObject !== undefined,
			documentObjects: Object.keys(options.documentObjects ?? {}),
		});
		this.diagnostics = this.bound.diagnostics.map((d) => ({ ...d }));
		this.gate = new CompileGate(this.bound, this.diagnostics);
		const s = options.session ?? {};
		// The meter reports big runtime operations to the guard of the run in progress.
		const meter = {
			charge: (work: number) => this.core.current?.guard.charge(work),
			poll: () => this.core.current?.guard.poll(),
		};
		const session = createSession({
			limits,
			meter,
			...(s.locale ? { locale: s.locale } : {}),
			...(s.ui ? { ui: s.ui } : {}),
			...(s.debug ? { debug: s.debug } : {}),
			...(s.environ ? { environ: s.environ } : {}),
			...(s.clock ? { clock: s.clock } : {}),
			...(s.utcOffset ? { utcOffset: s.utcOffset } : {}),
			...(s.environList ? { environList: s.environList } : {}),
			...(s.commandLine ? { commandLine: s.commandLine } : {}),
			continueDebugLines: true,
			...(s.projectName ? { projectName: s.projectName } : {}),
			...(s.platform ? { platform: s.platform } : {}),
		});
		this.core = new InterpreterCore(
			this.bound,
			session,
			{
				dataStructs,
				...(options.debugger ? { debugger: new DebugSettings(options.debugger) } : {}),
				lazyUserForms,
				...(options.unloadUserForm ? { unloadUserForm: options.unloadUserForm } : {}),
				...(options.createUserForm ? { createUserForm: options.createUserForm } : {}),
				globals: normalizeDocumentObjects(options.globals),
				...(options.takeHostEvents ? { takeHostEvents: options.takeHostEvents } : {}),
				globalObject: options.globalObject,
				documentObjects,
			},
			limits,
			{
				signal: options.signal,
				isCancelled: options.isCancelled,
				yieldMillis: options.yieldMillis ?? DEFAULT_YIELD_MILLIS,
			},
			this.gate,
		);
	}

	private get scheduler(): RunScheduler {
		return this.core.scheduler;
	}

	get isRunning(): boolean {
		return this.scheduler.isRunning;
	}

	procedures(): VbaProcedure[] {
		return this.bound.modules.flatMap((m) => {
			const byName = new Map<string, BoundProcedure>();
			for (const b of m.procedures) {
				const key = `${b.kind} ${b.name.toLowerCase()}`;
				if (!byName.has(key)) byName.set(key, b);
			}
			return listProcedures(m.ast, { moduleKind: m.kind, moduleName: m.name }).map((p) => {
				const bound = byName.get(`${p.kind} ${p.name.toLowerCase()}`);
				return {
					...p,
					module: m.name,
					moduleKind: m.kind,
					canRun: bound ? !this.gate.isBlocked(bound) : this.gate.moduleError(m) === null,
				};
			});
		});
	}

	run(name: string, args: readonly Value[] = []): Promise<VbaRunResult> {
		const found = this.bound.findGroup(name);
		if (found === 'ambiguous')
			return Promise.resolve(notRun(35, `Ambiguous name detected: ${name}`));
		const proc = found ? (found.method ?? found.get) : null;
		if (!proc || proc.module.perInstance)
			return Promise.resolve(notRun(35, `Sub or Function not defined: ${name}`));
		return this.start(proc, () => args.map((v) => new TempCell(v)), proc.kind !== 'Sub');
	}

	fireEvent(objectName: string, event: string, args: readonly Ref[]): Promise<VbaRunResult> {
		const m = this.bound.module(objectName);
		const host = this.core.host.documentObjects.get(objectName.toLowerCase());
		const proc = m && host ? m.handler(host.typeName(), event) : null;
		if (!proc) return Promise.resolve({ status: 'completed', ok: true, steps: 0 });
		return this.start(proc, () => args.slice(0, proc.params.length), false);
	}

	reset(): Promise<void> {
		return this.scheduler.serial(() => this.core.reset());
	}

	dispose(): void {
		this.scheduler.disposed = true;
		this.core.current?.debugger?.dispose();
		// File work in progress stops at its next platform call; what is open is written back.
		this.core.session.files.endWork();
		try {
			const r = this.core.reset();
			if (r instanceof Promise) r.catch(() => undefined);
		} catch {
			// Open files are written back on a best-effort basis when the program is disposed.
		}
	}

	/** Runs `proc` in a run of its own, or inside the run in progress when called from it. */
	private start(
		proc: BoundProcedure,
		args: () => Ref[],
		isFunction: boolean,
	): Promise<VbaRunResult> {
		const blocked = this.gate.blocking(proc);
		if (blocked) return Promise.resolve(compileFailure(blocked));
		const fixed = proc.params.at(-1)?.paramArray ? proc.params.length - 1 : undefined;
		const body = (run: RunContext) => {
			const refs = args();
			const rest = fixed === undefined ? [] : refs.slice(fixed);
			return this.core.invoke(proc, refs.slice(0, fixed), rest, null, run);
		};
		const joined = this.scheduler.joinable;
		if (joined) return this.scheduler.nested(joined, body, isFunction);
		return this.scheduler.serial(() => this.scheduler.execute(body, isFunction));
	}
}

/** The tree-walking interpreter: binds `options.modules` and returns the runnable program. */
export function createInterpreter(
	options: InterpreterOptions,
): VbaProgram & { readonly supportsHostEventContinuation: true; readonly supportsDebugger: true } {
	return new Interpreter(options);
}
