// The interpreter's services: module state, compiled procedures (compiled on first call),
// procedure activation, constants, user-defined types, and object creation and conversion.
import {
	VT,
	VbaArray,
	VbaRuntimeError,
	arrayOf,
	collectionObject,
	defineUdt,
	letAs,
	scalar,
	toLng,
	vArr,
	vLng,
	vObj,
	type Ref,
	type UdtField,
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
import { andThen, type MaybePromise, type MaybeValue } from './async';
import type { CompiledProcedure } from './compile/types';
import { collectGarbage, execute } from './executor';
import { Frame, closeCursors } from './frame';
import { LibraryDispatch } from './library';
import { LimitGuard, type CancelSources } from '../exec/limit-guard';
import { ModuleRuntime } from './module-runtime';
import { ModuleState } from './module-state';
import { ClassInstance, classInstanceOf } from './objects/class-instance';
import { InterfaceView } from './objects/interface-view';
import { defaultInterface, release, retain } from './objects/lifetime';
import { debugObject, errObject } from './objects/library-objects';
import { RunContext, type Terminable } from './run-context';
import { RunScheduler } from './scheduler';
import type { CompileGate } from '../exec/compile-gate';
import { VbaCompileError, isTrappable } from '../exec/outcome';
import type { HostScope, Services } from './services';
import { ArrayCell, ElementRef, TempCell, VariantCell } from './storage';
import type { VbaExecLimits } from '../exec/contract';
import type { ArrayBound } from '../lang/index';

export class InterpreterCore implements Services {
	readonly library = new LibraryDispatch();
	readonly err: VbaObject;
	readonly debug: VbaObject;
	/** The run in progress (runs are serialised by the scheduler). */
	current: RunContext | null = null;
	readonly scheduler: RunScheduler;
	/** Connected WithEvents variables, disconnected by `End`, Reset and dispose. */
	readonly connections = new Set<{ detach(): void }>();
	private readonly runtimes = new Map<BoundModule, ModuleRuntime>();
	private readonly states = new Map<BoundModule, ModuleState>();
	private readonly code = new Map<BoundProcedure, CompiledProcedure>();
	private readonly constants = new Map<ConstSymbol, Value>();
	private readonly enums = new Map<EnumMemberSymbol, Value>();
	private readonly udts = new Map<UdtSymbol, UdtType>();
	private readonly defaults = new Map<BoundModule, Value>();

	constructor(
		readonly program: BoundProgram,
		readonly session: VbaSession,
		readonly host: HostScope,
		private readonly limits: VbaExecLimits,
		cancel: CancelSources = {},
		private readonly gate: CompileGate | null = null,
	) {
		this.scheduler = new RunScheduler(this, cancel);
		this.err = errObject(session);
		this.debug = debugObject(session);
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
	 * default instances dropped, WithEvents disconnected. No Class_Terminate runs.
	 */
	/** End and the VBE's Reset: module state, events and open files (written back first). */
	reset(): MaybePromise<void> {
		for (const c of [...this.connections]) c.detach();
		this.connections.clear();
		for (const s of this.states.values()) s.reset();
		this.defaults.clear();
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

	newRun(cancel: CancelSources = {}): RunContext {
		return new RunContext(this.session, new LimitGuard(this.limits, cancel), this);
	}

	activeRun(): RunContext {
		return this.current ?? this.newRun();
	}

	enter<T>(work: (run: RunContext) => MaybePromise<T>, halted: T): MaybePromise<T> {
		return this.scheduler.enter(work, halted);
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
		rest: readonly Value[],
		instance: ClassInstance | null,
		run: RunContext,
	): MaybeValue {
		const broken = this.gate?.moduleError(p.module);
		if (broken) throw new VbaCompileError(broken);
		const code = this.compiled(p);
		run.guard.enter();
		const n = p.params.length;
		const slots: Ref[] = new Array<Ref>(p.frameSize);
		const owned: Ref[] = [];
		// A caller's temporary object argument lives until the call ends; an array whose element
		// is passed ByRef cannot be resized while the callee holds the element (error 10).
		const held: Value[] = [];
		const locks: VbaArray[] = [];
		const unhold = () => {
			for (const v of held) release(v);
			for (const a of locks) a.locked--;
		};
		try {
			for (let i = 0; i < n; i++) {
				const plan = code.params[i] as CompiledProcedure['params'][number];
				const a = args[i] ?? null;
				let cell: Ref;
				if (plan.paramArray) cell = new VariantCell(vArr(arrayOf(rest, 0, this.session)));
				else if (a === null) {
					if (!plan.optional) throw new VbaRuntimeError(449);
					cell = plan.cell();
					if (plan.omitted) cell.set(plan.omitted);
				} else if (plan.byRef && !(a instanceof TempCell)) cell = a;
				else {
					cell = plan.cell();
					cell.set(a.get());
				}
				if (cell !== a) owned.push(cell);
				if (a instanceof TempCell && a.value.vt === 9) {
					retain(a.value);
					held.push(a.value);
				} else if (cell === a && a instanceof ElementRef) {
					a.array.locked++;
					locks.push(a.array);
				}
				slots[i] = cell;
			}
			const result = code.result ? code.result() : new VariantCell();
			slots[n] = result;
			owned.push(result);
			for (let j = 0; j < code.locals.length; j++) {
				const cell = (code.locals[j] as () => Ref)();
				slots[n + 1 + j] = cell;
				owned.push(cell);
			}
		} catch (e) {
			unhold();
			run.guard.leave();
			throw e;
		}
		const statics = code.statics.length > 0 ? this.statics(p, code, instance) : [];
		const me =
			instance ??
			(p.module.kind === 'document'
				? (this.host.documentObjects.get(p.module.name.toLowerCase()) ?? null)
				: null);
		const f = new Frame(code, run, slots, me, instance, statics);
		instance?.retain();
		const leave = (): Value => {
			if (f.handler.handling) this.session.err.clear();
			const value = (slots[n] as Ref).get();
			// Locals, With subjects and Me go at the callee's depth, so an error exit can collect them.
			// Locals go in reverse order of declaration, as in Office.
			for (let i = owned.length - 1; i >= 0; i--) {
				const cell = owned[i] as Ref;
				const v = cell instanceof ArrayCell ? cell.value : cell.get();
				if (v.vt === 9) release(v);
				else if (v.vt === 8192 && cell instanceof ArrayCell) v.v.releaseAll();
			}
			for (const v of f.with) if (v) release(v);
			closeCursors(f);
			unhold();
			instance?.release();
			run.guard.leave();
			return value;
		};
		/** An error leaves the procedure: its locals terminate before any caller's handler runs. */
		const fail = (e: unknown): MaybePromise<never> => {
			leave();
			// End, a limit, cancel, Stop and compile errors end the run without Class_Terminate, as
			// End does in Office (conformance case end_terminate).
			if (!isTrappable(e)) throw e;
			const g = collectGarbage(run, f.depth, f.since);
			if (g instanceof Promise)
				return g.then(() => {
					throw e;
				});
			throw e;
		};
		let r;
		try {
			r = execute(f);
		} catch (e) {
			return fail(e);
		}
		if (r instanceof Promise) return r.then(leave, fail);
		return leave();
	}

	private statics(
		p: BoundProcedure,
		code: CompiledProcedure,
		instance: ClassInstance | null,
	): Ref[] {
		const store = instance ? instance.statics : this.moduleState(p.module).statics;
		let s = store.get(p);
		if (!s) {
			s = code.statics.map((make) => make());
			store.set(p, s);
		}
		return s;
	}

	constValue(c: ConstSymbol): Value {
		let v = this.constants.get(c);
		if (!v) {
			const m = this.program.module(c.module);
			if (!m) throw new VbaRuntimeError(51);
			v = this.runtime(m).consts.value(c.value);
			if (c.type?.kind === 'scalar') v = letAs(c.type.vt, scalar(v), this.session);
			this.constants.set(c, v);
		}
		return v;
	}

	enumValue(e: EnumMemberSymbol): Value {
		let v = this.enums.get(e);
		if (!v) {
			const m = this.program.module(e.module);
			if (!m) throw new VbaRuntimeError(51);
			if (e.value) v = vLng(this.runtime(m).consts.number(e.value));
			else if (e.previous) v = vLng(toLng(this.enumValue(e.previous)) + 1);
			else v = vLng(0);
			this.enums.set(e, v);
		}
		return v;
	}

	udtType(u: UdtSymbol): UdtType {
		let t = this.udts.get(u);
		if (t) return t;
		const m = this.program.module(u.module);
		if (!m) throw new VbaRuntimeError(51);
		const rt = this.runtime(m);
		const fields: UdtField[] = u.fields.map((f) => this.udtField(rt, f.name, f.type, f.bounds));
		t = defineUdt(u.name, fields);
		this.udts.set(u, t);
		return t;
	}

	private udtField(
		rt: ModuleRuntime,
		name: string,
		type: StaticType,
		bounds: readonly ArrayBound[] | null,
	): UdtField {
		switch (type.kind) {
			case 'scalar':
				return type.fixedLength
					? { name, vt: type.vt, fixedLength: rt.consts.number(type.fixedLength) }
					: { name, vt: type.vt };
			case 'object':
				return { name, vt: VT.Object };
			case 'udt':
				return { name, vt: VT.UserDefinedType, type: this.udtType(type.udt) };
			case 'array': {
				const make = rt.cells.make(type, { bounds, isNew: false, base: rt.module.options.base });
				return { name, vt: VT.Array, array: () => (make().get() as { v: VbaArray }).v };
			}
			default:
				return { name, vt: VT.Variant };
		}
	}

	createObject(type: StaticType, run: RunContext): MaybeValue {
		if (type.kind !== 'object') throw new VbaRuntimeError(429);
		const cls = type.classModule ? this.program.module(type.classModule) : undefined;
		if (cls && cls.kind === 'class') return this.instantiate(cls, run);
		if ((type.className ?? '').toLowerCase().replace(/^vba\./, '') === 'collection')
			return vObj(collectionObject(this.session));
		throw new VbaRuntimeError(
			429,
			`ActiveX component can't create object (${type.className ?? 'Object'})`,
		);
	}

	private instantiate(m: BoundModule, run: RunContext): MaybeValue {
		const instance = new ClassInstance(m, this);
		instance.vars.push(...this.runtime(m).variables(instance));
		run.queue(instance);
		const init = m.groups.get('class_initialize')?.method;
		const value = vObj(instance);
		if (!init) return value;
		return andThen(this.invoke(init, [], [], instance, run), () => value);
	}

	defaultInstance(m: BoundModule, run: RunContext): MaybeValue {
		const known = this.defaults.get(m);
		if (known) return known;
		return andThen(this.instantiate(m, run), (v) => {
			classInstanceOf(v)?.escape();
			this.defaults.set(m, v);
			return v;
		});
	}

	castObject(type: StaticType): (v: Value) => Value {
		if (type.kind !== 'object' || !type.classModule) return defaultInterface;
		const target = this.program.module(type.classModule);
		if (!target) return defaultInterface;
		return (v) => {
			if (v.vt !== 9 || v.v === null) return v;
			const o = v.v;
			const instance = classInstanceOf(v);
			if (!instance) throw new VbaRuntimeError(13);
			if (instance.module === target) return vObj(instance);
			if (!instance.module.implements.includes(target)) throw new VbaRuntimeError(13);
			if (o instanceof InterfaceView && o.iface === target) return v;
			return vObj(new InterfaceView(instance, target));
		};
	}
}
