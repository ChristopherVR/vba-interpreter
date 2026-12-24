// The interpreter's services: module state, compiled procedures (compiled on first call) and the
// run in progress. Procedure calls (`ProcedureInvoker`), declared values (`DeclaredValues`) and
// object creation (`ObjectFactory`) are classes of their own; the core puts them behind the one
// `Services` interface compiled code and objects see.
import {
	ownObject,
	type Ref,
	type UdtType,
	type Value,
	type VbaObject,
	type VbaSession,
} from '../runtime/index';
import type {
	BoundModule,
	BoundProcedure,
	BoundProgram,
	ConstSymbol,
	EnumMemberSymbol,
	StaticType,
	UdtSymbol,
} from '../semantic/index';
import type { MaybePromise, MaybeValue } from './async';
import type { AssignmentStatement } from '../lang/index';
import type { CompiledProcedure, Eval } from './compile/types';
import { DeclaredValues } from './declared-values';
import { ProcedureInvoker } from './invoke';
import { FormInstances } from './form-instances';
import { LibraryDispatch } from './library';
import { LimitGuard, type CancelSources } from '../exec/limit-guard';
import { ModuleRuntime } from './module-runtime';
import { ModuleState } from './module-state';
import type { ClassInstance } from './objects/class-instance';
import { ObjectFactory } from './objects/factory';
import { fields } from './objects/fields';
import { debugObject, errObject } from './objects/library-objects';
import { RunContext, type Terminable } from './run-context';
import { UserForms } from './user-forms';
import { RunScheduler } from './scheduler';
import { VbaCompileError } from '../exec/outcome';
import type { CompileGate } from '../exec/compile-gate';
import type { HostScope, Services } from './services';
import type { VbaExecLimits } from '../exec/contract';

export class InterpreterCore implements Services {
	readonly library = new LibraryDispatch();
	readonly fields = fields;
	readonly err: VbaObject;
	readonly debug: VbaObject;
	readonly formInstances: FormInstances = new FormInstances(this);
	/** The run in progress (runs are serialised by the scheduler). */
	current: RunContext | null = null;
	readonly scheduler: RunScheduler;
	readonly forms: UserForms;
	/** Connected WithEvents variables, disconnected by `End`, Reset and dispose. */
	readonly connections = new Set<{ detach(): void }>();
	private readonly runtimes = new Map<BoundModule, ModuleRuntime>();
	private readonly states = new Map<BoundModule, ModuleState>();
	private readonly code = new Map<BoundProcedure, CompiledProcedure>();
	private readonly invoker: ProcedureInvoker;
	private readonly declared: DeclaredValues;
	private readonly objects: ObjectFactory;

	constructor(
		readonly program: BoundProgram,
		readonly session: VbaSession,
		readonly host: HostScope,
		private readonly limits: VbaExecLimits,
		cancel: CancelSources = {},
		gate: CompileGate | null = null,
	) {
		const runtime = (m: BoundModule) => this.runtime(m);
		this.invoker = new ProcedureInvoker(this, gate);
		this.forms = new UserForms(program, host, (p, args, run) => {
			// Form events are implicit entry points outside the caller's static call graph.
			const blocked = gate?.blocking(p);
			if (blocked) throw new VbaCompileError(blocked);
			return this.invoker.invoke(p, args, [], null, run);
		});
		this.declared = new DeclaredValues(program, session, runtime);
		this.objects = new ObjectFactory(this, runtime);
		this.scheduler = new RunScheduler(this, cancel);
		this.err = ownObject(errObject(session), 'err');
		this.debug = ownObject(
			debugObject(session, () => this.current?.debugger?.assertion()),
			'debug',
		);
	}

	runtime(m: BoundModule): ModuleRuntime {
		let r = this.runtimes.get(m);
		if (!r) {
			r = new ModuleRuntime(this, m);
			this.runtimes.set(m, r);
		}
		return r;
	}

	moduleState(m: BoundModule): ModuleState {
		let s = this.states.get(m);
		if (!s) {
			s = new ModuleState(m, () => this.runtime(m).variables(null));
			this.states.set(m, s);
		}
		return s;
	}

	/** Creates every module's variables (after a reset, before a run). */
	ensureModules(): void {
		for (const m of this.program.modules) if (!m.perInstance) this.moduleState(m).ensure();
	}

	/**
	 * `End` and the VBE's Reset: every module variable and Static local back to its initial value,
	 * default instances dropped, WithEvents disconnected, open files written back and closed. No
	 * Class_Terminate runs.
	 */
	reset(): MaybePromise<void> {
		for (const c of [...this.connections]) c.detach();
		this.connections.clear();
		for (const s of this.states.values()) s.reset();
		this.objects.reset();
		this.forms.reset();
		this.formInstances.reset();
		return this.session.files.reset();
	}

	compiled(p: BoundProcedure): CompiledProcedure {
		let c = this.code.get(p);
		if (!c) {
			c = this.runtime(p.module).compile(p);
			this.code.set(p, c);
		}
		return c;
	}

	watch(p: BoundProcedure, s: AssignmentStatement, kind: 'value' | 'assign'): Eval {
		return this.runtime(p.module).watch(p, s, kind);
	}

	newRun(cancel: CancelSources = {}): RunContext {
		return new RunContext(this.session, new LimitGuard(this.limits, cancel), this);
	}

	activeRun(): RunContext {
		return this.current ?? this.newRun();
	}

	enter<T>(work: (run: RunContext) => MaybePromise<T>, halted: T): MaybePromise<T> {
		return this.scheduler.enter(work, halted);
	}

	enterModal<T>(
		waiting: () => boolean,
		work: (run: RunContext) => MaybePromise<T>,
		halted: T,
	): MaybePromise<T> {
		return this.scheduler.joinable
			? this.scheduler.enter(work, halted)
			: this.scheduler.enterModal(waiting, work, halted);
	}

	lastReleased(o: Terminable): void {
		if (this.current) {
			this.current.queue(o);
			return;
		}
		// The host dropped the last reference outside a run: Class_Terminate runs as a callback.
		const r = this.scheduler.enter((run) => run.queue(o), undefined);
		if (r instanceof Promise) r.catch(() => undefined);
	}

	invoke(
		p: BoundProcedure,
		args: readonly (Ref | null)[],
		rest: readonly (Ref | null)[],
		instance: ClassInstance | null,
		run: RunContext,
	): MaybeValue {
		if (p.module.kind === 'document')
			return this.forms.procedure(p, run, () => this.invoker.invoke(p, args, rest, instance, run));
		return this.invoker.invoke(p, args, rest, instance, run);
	}

	constValue(c: ConstSymbol): Value {
		return this.declared.constValue(c);
	}

	enumValue(e: EnumMemberSymbol): Value {
		return this.declared.enumValue(e);
	}

	udtType(u: UdtSymbol): UdtType {
		return this.declared.udtType(u);
	}

	createObject(type: StaticType, run: RunContext): MaybeValue {
		return this.objects.createObject(type, run);
	}

	defaultInstance(m: BoundModule, run: RunContext): MaybeValue {
		return this.objects.defaultInstance(m, run);
	}

	dropDefault(o: ClassInstance): void {
		this.objects.dropDefault(o);
	}

	castObject(type: StaticType): (v: Value) => Value {
		return this.objects.castObject(type);
	}
}
