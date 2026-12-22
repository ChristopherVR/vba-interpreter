// An object of a class module ([MS-VBAL] 5.2.4): its fields and Static locals, member dispatch
// for callers that only know the host object protocol, events, and the reference count behind
// Class_Terminate.
import {
	MISSING,
	hostLet,
	letDefault,
	letInto,
	letValue,
	placeArguments,
	scalar,
	toLng,
	VbaRuntimeError,
	type EventSink,
	type LetPort,
	type NamedArgs,
	type Ref,
	type Value,
	type VbaObject,
	type VObj,
} from '../../runtime/index';
import { isTrappable } from '../../exec/outcome';
import { PropertyGroup, type BoundModule, type BoundProcedure } from '../../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import type { RunContext } from '../run-context';
import type { Services } from '../services';
import { clearCell, letPlaceOfRef, TempCell } from '../storage';
import { counted, escape, type Counted } from './lifetime';

/** Internal VBA calls may lend named storage. The public object protocol carries only values. */
export type NamedRefs = ReadonlyMap<string, Ref>;
export type Access = 'get' | 'let' | 'set' | 'call';

const temps = (args: readonly Value[]): Ref[] => args.map((a) => new TempCell(a));
function namedTemps(named: NamedArgs | undefined): NamedRefs | undefined {
	if (!named) return undefined;
	const out = new Map<string, Ref>();
	for (const [name, value] of named) out.set(name, new TempCell(value));
	return out;
}
const EMPTY: Value = { vt: 0 };

export class ClassInstance implements VbaObject, Counted {
	readonly vars: Ref[] = [];
	readonly statics = new Map<BoundProcedure, Ref[]>();
	private readonly sinks = new Set<EventSink>();
	private refs = 0;
	private escaped = false;
	private terminated = false;
	/** A form's host object: members the module does not declare are its. */
	base: VbaObject | null = null;
	/** Calls to the host object that have not answered yet (a modal Show). */
	awaited = 0;
	onTerminated: (() => void) | null = null;

	constructor(
		readonly module: BoundModule,
		private readonly services: Services,
	) {
		counted(this);
	}

	typeName(): string {
		return this.module.name;
	}

	identity(): unknown {
		return this;
	}

	get(name: string, args: readonly Value[], named?: NamedArgs): MaybeValue {
		return this.external(name, 'get', args, named, undefined, false);
	}

	let(name: string, args: readonly Value[], value: Value, named?: NamedArgs): MaybePromise<void> {
		return andThen(this.external(name, 'let', args, named, value, false), () => undefined);
	}

	set(name: string, args: readonly Value[], value: VObj, named?: NamedArgs): MaybePromise<void> {
		return andThen(this.external(name, 'set', args, named, value, false), () => undefined);
	}

	call(name: string, args: readonly Value[], named?: NamedArgs): MaybeValue {
		return this.external(name, 'call', args, named, undefined, false);
	}

	enumerate(): Iterable<Value> | AsyncIterable<Value> {
		const g = this.module.newEnum;
		if (!g) throw new VbaRuntimeError(438);
		const r = this.external(g.name, 'get', [], undefined, undefined, true);
		const items = (v: Value): Iterable<Value> | AsyncIterable<Value> => {
			if (v.vt !== 9 || v.v === null || !v.v.enumerate) throw new VbaRuntimeError(438);
			return v.v.enumerate();
		};
		if (!(r instanceof Promise)) return items(r);
		return {
			async *[Symbol.asyncIterator]() {
				yield* items(await r);
			},
		};
	}

	/**
	 * A call through the host object protocol (by the host, a runtime operation or late binding):
	 * it joins the run in progress or runs as a callback of its own (`Services.enter`).
	 * `internal` reaches private members (an interface's implementation).
	 */
	external(
		name: string,
		access: Access,
		args: readonly Value[],
		named: NamedArgs | undefined,
		value: Value | undefined,
		internal: boolean,
		contract?: BoundProcedure,
	): MaybeValue {
		const invoke = (run: RunContext) =>
			this.dispatch(name, access, temps(args), namedTemps(named), value, run, internal, contract);
		// Runtime scalar inspection can synchronously read a default property.
		if (
			this.services.host.debugger &&
			access === 'get' &&
			!args.length &&
			(name === '' || (contract && contract.module.defaultMember?.get === contract))
		)
			return this.services.enter(
				(run) =>
					run.debugger && run.guard.depth > 0
						? run.debugger.synchronous(() => invoke(run))
						: invoke(run),
				EMPTY,
			);
		return this.services.enter(invoke, EMPTY);
	}

	connect(sink: EventSink): () => void {
		this.sinks.add(sink);
		return () => this.sinks.delete(sink);
	}

	/** `RaiseEvent`: runs every connected handler in turn; arguments are references. */
	raise(event: string, args: readonly Ref[]): MaybePromise<void> {
		const sinks = [...this.sinks];
		const next = (i: number): MaybePromise<void> => {
			for (; i < sinks.length; i++) {
				const r = (sinks[i] as EventSink).fire(this, event, args);
				if (r instanceof Promise) return r.then(() => next(i + 1));
			}
			return undefined;
		};
		return next(0);
	}

	/**
	 * Calls a member with argument references (the interpreter's own calls pass ByRef arguments
	 * through). `value` is the right-hand side of a Let or Set. Private members are reachable only
	 * with `internal` (an interface implementation, `Class_Initialize`).
	 */
	dispatch(
		name: string,
		access: Access,
		args: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
		run: RunContext,
		internal = false,
		contract?: BoundProcedure,
	): MaybeValue {
		const group =
			name === '' ? this.module.defaultMember : this.module.members.get(name.toLowerCase());
		if (!group) return run.answer(this.inherited(name, access, args, named, value));
		if (!(group instanceof PropertyGroup)) {
			if (group.kind !== 'variable' || (!group.isPublic && !internal))
				throw new VbaRuntimeError(438);
			return this.field(group.slot, access, args, value, run);
		}
		const proc = group.forAccess(access);
		// `obj.Items(1) = x` where only a Get without arguments exists: the arguments and the value
		// go to the default member of the object it returns.
		const getter = group.get;
		if (!proc && value && args.length > 0 && getter?.params.length === 0) {
			if (getter.visibility !== 'public' && !internal) throw new VbaRuntimeError(438);
			const r = this.services.invoke(getter, [], [], this, run);
			return andThen(r, (v) =>
				v.vt === 9 ? storeWithArgs(v, access, args, value, run) : fail451(),
			);
		}
		// Excel reports 450 for Set to a named, late-bound property lacking a
		// Property Set. An unnamed default member and a Let follow different rules.
		if (
			!proc &&
			access === 'set' &&
			name !== '' &&
			!internal &&
			(group.get?.visibility === 'public' || group.let?.visibility === 'public')
		)
			throw new VbaRuntimeError(450);
		if (!proc) throw new VbaRuntimeError(451);
		// Late binding reaches Public members only (a Friend member is early-bound only).
		if (proc.visibility !== 'public' && !internal) throw new VbaRuntimeError(438);
		const reading = access === 'get' || access === 'call';
		const takes = proc.params.length;
		if (reading && takes === 0 && args.length > 0) {
			// `obj.Items(1)` where Items takes no arguments: index what it returns.
			const r = this.services.invoke(proc, [], [], this, run);
			return andThen(r, (v) => applyArgs(v, args, run));
		}
		const placed = place(contract ?? proc, args, named, value);
		return this.services.invoke(proc, placed.args, placed.rest, this, run);
	}

	private inherited(...call: Parameters<ClassInstance['askBase']>): MaybeValue {
		const r = this.askBase(...call);
		if (!(r instanceof Promise)) return r;
		this.awaited++;
		return r.finally(() => this.awaited--);
	}

	private askBase(
		name: string,
		access: Access,
		args: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
	): MaybeValue {
		const o = this.base;
		if (!o) throw new VbaRuntimeError(438);
		// The host may keep what it is given: those objects are no longer counted.
		const given = (v: Value): Value => {
			escape(v);
			return v;
		};
		const list = args.map((a) => (a ? given(a.get()) : MISSING));
		const byName = named && new Map([...named].map(([k, ref]) => [k, given(ref.get())] as const));
		switch (access) {
			case 'get':
				return o.get(name, list, byName);
			case 'call':
				return o.call(name, list, byName);
			case 'let':
				return andThen(o.let(name, list, given(value ?? MISSING)), () => EMPTY);
			case 'set':
				return andThen(o.set(name, list, given(value ?? MISSING) as VObj), () => EMPTY);
		}
	}

	private field(
		slot: number,
		access: Access,
		args: readonly (Ref | null)[],
		value: Value | undefined,
		run: RunContext,
	): MaybeValue {
		const ref = this.vars[slot] as Ref;
		if (access === 'let' || access === 'set') {
			if (args.length > 0) return storeWithArgs(ref.get(), access, args, value ?? MISSING, run);
			if (access === 'let') return letField(ref, value ?? MISSING, run);
			ref.set(value ?? MISSING);
			return EMPTY;
		}
		const v = ref.get();
		return args.length === 0 ? v : applyArgs(v, args, run);
	}

	retain(): void {
		this.refs++;
	}

	release(): void {
		if (this.refs > 0) this.refs--;
		if (this.refs > 0 || this.escaped || this.terminated) return;
		this.services.lastReleased(this);
	}

	escape(): void {
		this.escaped = true;
	}

	/**
	 * Runs Class_Terminate once no counted reference is left (checked at the end of a statement,
	 * so a function's result on its way to a variable is not terminated), then releases the
	 * objects the instance's own fields and the Static variables of its procedures hold.
	 */
	terminate(run: RunContext): MaybeValue | undefined {
		if (this.terminated || this.escaped || this.refs > 0) return undefined;
		this.terminated = true;
		const p = this.module.groups.get(
			this.module.kind === 'form' ? 'userform_terminate' : 'class_terminate',
		)?.method;
		const done = (): undefined => {
			for (const ref of this.vars) clearCell(ref);
			for (const cells of this.statics.values()) for (const ref of cells) clearCell(ref);
			this.onTerminated?.();
			if (this.module.kind === 'form') this.services.formInstances.terminated(this);
			return undefined;
		};
		if (!p) return done();
		// An error that leaves Class_Terminate ends the object all the same, with what it holds.
		const failed = (e: unknown): never => {
			if (isTrappable(e)) done();
			throw e;
		};
		let r: MaybeValue;
		try {
			r = this.services.invoke(p, [], [], this, run);
		} catch (e) {
			return failed(e);
		}
		return r instanceof Promise ? (r.then(done, failed) as Promise<never>) : done();
	}
}

/**
 * `obj.Field = value`: a field takes the value as a variable would, except that an object field
 * passes the value's default member read once on to its own object's default member (Office calls
 * the field's Let with that value).
 */
function letField(ref: Ref, value: Value, run: RunContext): MaybeValue {
	const kind = letPlaceOfRef(ref);
	if (kind !== 'object') return andThen(run.answer(letInto(ref, kind, value)), () => EMPTY);
	const port: LetPort<Value> = {
		let: (o, name, args, v) => run.answer(o.let(name, args, v)),
		get: (o, name, args) => run.answer(o.get(name, args)),
	};
	return andThen(run.answer(letValue(value)), (v) =>
		andThen(letDefault(ref.get(), v, port), () => EMPTY),
	);
}

/** Places positional and named arguments (and a Let/Set value) on a procedure's parameters. */
export function place(
	proc: BoundProcedure,
	args: readonly (Ref | null)[],
	named: NamedRefs | undefined,
	value: Value | undefined,
): { args: (Ref | null)[]; rest: (Ref | null)[] } {
	// A ParamArray, last but for the value of a Let or Set, takes what is left in `rest`.
	const params = proc.params.filter((p) => !p.paramArray);
	const fixed = params.length;
	const valueSlot = value === undefined ? -1 : fixed - 1;
	const limit = valueSlot >= 0 ? valueSlot : fixed;
	if (args.length > limit && fixed === proc.params.length) throw new VbaRuntimeError(450);
	let out = args.slice(0, limit);
	if (named) {
		const formals = params.slice(0, limit);
		out = placeArguments(
			out,
			named,
			formals.map((p) => p.name),
			null,
			formals.filter((p) => !p.optional).length,
		);
	}
	while (out.length < limit) out.push(null);
	const rest = args.slice(limit);
	if (valueSlot >= 0) out[valueSlot] = new TempCell(value as Value);
	return { args: out, rest };
}

/** Applies arguments to a value: an array element, or the default member of an object. */
function applyArgs(v: Value, args: readonly (Ref | null)[], run: RunContext): MaybeValue {
	const values = args.map((a) => a?.get() ?? MISSING);
	if (v.vt === 8192) return v.v.get(values.map((x) => toLng(scalar(x), run.session)));
	if (v.vt !== 9) throw new VbaRuntimeError(450);
	if (v.v === null) throw new VbaRuntimeError(91);
	if (v.v instanceof ClassInstance) return v.v.dispatch('', 'get', args, undefined, undefined, run);
	return run.answer(v.v.get('', values));
}

const fail451 = (): never => {
	throw new VbaRuntimeError(451);
};

/** `obj.Field(args) = value`: assigns the default member of the object the field holds. */
function storeWithArgs(
	v: Value,
	access: Access,
	args: readonly (Ref | null)[],
	value: Value,
	run: RunContext,
): MaybeValue {
	if (v.vt !== 9) throw new VbaRuntimeError(450);
	const o = v.v;
	if (o === null) throw new VbaRuntimeError(91);
	if (o instanceof ClassInstance) return o.dispatch('', access, args, undefined, value, run);
	const values = args.map((a) => {
		const x = a?.get() ?? MISSING;
		escape(x);
		return x;
	});
	if (access === 'set') return andThen(run.answer(o.set('', values, value as VObj)), () => EMPTY);
	return andThen(hostLet(o, '', values, value, undefined, undefined, run.awaits), () => EMPTY);
}

/** The class instance a value holds (directly or through an interface view), else null. */
export function classInstanceOf(v: Value): ClassInstance | null {
	if (v.vt !== 9 || v.v === null) return null;
	const o = v.v;
	if (o instanceof ClassInstance) return o;
	const viewed = (o as { instance?: unknown }).instance;
	return viewed instanceof ClassInstance ? viewed : null;
}
