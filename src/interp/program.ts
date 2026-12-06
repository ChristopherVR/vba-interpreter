// The interpreter as a `VbaProgram` (exec/contract.ts): binds the project once, then runs
// procedures and event handlers one at a time, turning the outcome into a `VbaRunResult`.
import type {
	VbaExecLimits,
	VbaProcedure,
	VbaProgram,
	VbaProgramDiagnostic,
	VbaProgramOptions,
	VbaRunError,
	VbaRunResult,
} from '../exec/contract';
import { DEFAULT_EXEC_LIMITS } from '../exec/contract';
import { listProcedures } from '../lang/index';
import { VbaAbort, createSession, toVbaError, type Ref, type Value } from '../runtime/index';
import { bindProgram, type BoundProcedure, type BoundProgram } from '../semantic/index';
import { InterpreterCore } from './core';
import { collectGarbage } from './executor';
import type { RunContext } from './run-context';
import { StopSignal } from './signals';
import { TempCell } from './storage';

const lowerKeys = <T>(o: Readonly<Record<string, T>> | undefined): Record<string, T> =>
	Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.toLowerCase(), v]));

export class Interpreter implements VbaProgram {
	readonly diagnostics: readonly VbaProgramDiagnostic[];
	private readonly bound: BoundProgram;
	private readonly core: InterpreterCore;
	private readonly signal: AbortSignal | undefined;
	private queue: Promise<unknown> = Promise.resolve();
	private disposed = false;

	constructor(options: VbaProgramOptions) {
		const limits: VbaExecLimits = { ...DEFAULT_EXEC_LIMITS, ...options.limits };
		this.bound = bindProgram(options.modules, {
			...(options.constants ? { constants: options.constants } : {}),
			globals: Object.keys(options.globals ?? {}),
			globalObject: options.globalObject !== undefined,
			documentObjects: Object.keys(options.documentObjects ?? {}),
		});
		this.diagnostics = this.bound.diagnostics.map((d) => ({ ...d }));
		const s = options.session ?? {};
		const session = createSession({
			limits,
			...(s.locale ? { locale: s.locale } : {}),
			...(s.ui ? { ui: s.ui } : {}),
			...(s.debug ? { debug: s.debug } : {}),
			...(s.environ ? { environ: s.environ } : {}),
			...(s.clock ? { clock: s.clock } : {}),
			...(s.projectName ? { projectName: s.projectName } : {}),
		});
		this.core = new InterpreterCore(
			this.bound,
			session,
			{
				globals: lowerKeys(options.globals),
				globalObject: options.globalObject,
				documentObjects: new Map(Object.entries(lowerKeys(options.documentObjects))),
			},
			limits,
		);
		this.signal = options.signal;
	}

	procedures(): VbaProcedure[] {
		return this.bound.modules.flatMap((m) =>
			listProcedures(m.ast, { moduleKind: m.kind, moduleName: m.name }).map((p) => ({
				...p,
				module: m.name,
				moduleKind: m.kind,
			})),
		);
	}

	run(name: string, args: readonly Value[] = []): Promise<VbaRunResult> {
		return this.serial(() => {
			const found = this.bound.findGroup(name);
			if (found === 'ambiguous') return failed(35, `Ambiguous name detected: ${name}`);
			const proc = found ? (found.method ?? found.get) : null;
			if (!proc || proc.module.perInstance)
				return failed(35, `Sub or Function not defined: ${name}`);
			return this.execute(
				proc,
				args.map((v) => new TempCell(v)),
				proc.kind !== 'Sub',
			);
		});
	}

	fireEvent(objectName: string, event: string, args: readonly Ref[]): Promise<VbaRunResult> {
		return this.serial(() => {
			const m = this.bound.module(objectName);
			const host = this.core.host.documentObjects.get(objectName.toLowerCase());
			if (!m || !host) return { ok: true };
			const proc = m.handler(host.typeName(), event);
			if (!proc) return { ok: true };
			return this.execute(proc, args.slice(0, proc.params.length), false);
		});
	}

	dispose(): void {
		this.disposed = true;
		this.core.resetModules();
	}

	private serial(work: () => VbaRunResult | Promise<VbaRunResult>): Promise<VbaRunResult> {
		const next = this.queue.then(() =>
			this.disposed ? failed(51, 'The program was disposed') : work(),
		);
		this.queue = next.catch(() => undefined);
		return next;
	}

	private compileError(): VbaRunResult | null {
		const d = this.bound.diagnostics.find((x) => x.severity === 'error');
		if (!d) return null;
		return {
			ok: false,
			error: {
				number: 0,
				description: `Compile error: ${d.message}`,
				module: d.module,
				line: d.span.start.line,
			},
		};
	}

	private async execute(
		proc: BoundProcedure,
		args: Ref[],
		isFunction: boolean,
	): Promise<VbaRunResult> {
		const blocked = this.compileError();
		if (blocked) return blocked;
		const run = this.core.newRun(this.signal);
		this.core.current = run;
		try {
			this.core.ensureModules();
			const value = await this.core.invoke(proc, args, [], null, run);
			collectGarbage(run);
			return { ok: true, ...(isFunction ? { value } : {}), steps: run.guard.executed };
		} catch (e) {
			return this.outcome(e, run);
		} finally {
			this.core.current = null;
		}
	}

	private outcome(e: unknown, run: RunContext): VbaRunResult {
		const steps = run.guard.executed;
		if (e instanceof StopSignal) return { ok: true, aborted: 'stop', steps };
		if (e instanceof VbaAbort) {
			if (e.reason === 'end') {
				this.core.resetModules();
				return { ok: true, aborted: 'end', steps };
			}
			if (e.reason === 'internal')
				return { ok: false, error: { number: 51, description: e.message }, steps };
			const aborted = e.reason;
			return { ok: false, aborted, error: { number: 51, description: e.message }, steps };
		}
		const err = toVbaError(e);
		if (err instanceof VbaAbort) return this.outcome(err, run);
		const origin = typeof e === 'object' && e !== null ? run.origins.get(e) : undefined;
		const error: VbaRunError = {
			number: err.number,
			description: err.description,
			source: err.source || this.core.session.projectName,
			...(origin ? { module: origin.module, line: origin.line } : {}),
		};
		if (run.guard.depthExceeded && err.number === 28)
			return { ok: false, aborted: 'limit', error, steps };
		return { ok: false, error, steps };
	}
}

function failed(number: number, description: string): VbaRunResult {
	return { ok: false, error: { number, description } };
}

/** The tree-walking interpreter: binds `options.modules` and returns the runnable program. */
export function createInterpreter(options: VbaProgramOptions): VbaProgram {
	return new Interpreter(options);
}
