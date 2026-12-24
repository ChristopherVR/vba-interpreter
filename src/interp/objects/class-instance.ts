// An object of a class module ([MS-VBAL] 5.2.4): its fields and Static locals, member dispatch
// for callers that only know the host object protocol, events, and the reference count behind
// Class_Terminate.
import {
	MISSING,
	VbaRuntimeError,
	type EventSink,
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
import { clearCell, TempCell } from '../storage';
import { lateArguments } from './late-arguments';
import { place, settle } from './placing';
import { counted, escape, type Counted } from './lifetime';

/** Internal VBA calls may lend named storage. The public object protocol carries only values. */
export type NamedRefs = ReadonlyMap<string, Ref>;
export type Access = 'get' | 'let' | 'set' | 'call';
/**
 * How a member is reached: through `Object` or a Variant, through a variable of the class, or
 * `private` (an interface's implementation), which reaches Private members too.
 */
export type Reach = 'late' | 'early' | 'private';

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
			this.dispatch(
				name,
				access,
				temps(args),
				namedTemps(named),
				value,
				run,
				internal ? 'private' : 'late',
				contract,
			);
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
	 * through). `value` is the right-hand side of a Let or Set; `reach` says how the caller knows the
	 * object, which decides what Office does with a member used in the wrong way.
	 */
	dispatch(
		name: string,
		access: Access,
		args: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
		run: RunContext,
		reach: Reach = 'late',
		contract?: BoundProcedure,
	): MaybeValue {
		const group =
			name === '' ? this.module.defaultMember : this.module.members.get(name.toLowerCase());
		if (!group) return run.answer(this.inherited(name, access, args, named, value));
		if (!(group instanceof PropertyGroup)) {
			if (group.kind !== 'variable' || (!group.isPublic && reach !== 'private'))
				throw new VbaRuntimeError(438);
			const ref = this.vars[group.slot] as Ref;
			return this.services.fields.fieldAccess(
				ref,
				access,
				args,
				value ?? MISSING,
				run,
				reach !== 'late',
			);
		}
		if (reach === 'late') return this.late(group, name, access, args, named, value, run);
		const internal = reach === 'private';
		const proc = group.forAccess(access);
		// `obj.Items(1) = x` where only a Get without arguments exists: the arguments and the value
		// go to the default member of the object it returns.
		const getter = group.get;
		if (!proc && value && args.length > 0 && getter?.params.length === 0) {
			if (getter.visibility !== 'public' && !internal) throw new VbaRuntimeError(438);
			return andThen(this.services.invoke(getter, [], [], this, run), (v) =>
				this.services.fields.storeWithArgs(v, access, args, value, run, true),
			);
		}
		if (!proc) throw new VbaRuntimeError(451);
		if (proc.visibility !== 'public' && !internal) throw new VbaRuntimeError(438);
		const reading = access === 'get' || access === 'call';
		if (reading && proc.params.length === 0 && args.length > 0) {
			// `obj.Items(1)` where Items takes no arguments: index what it returns.
			const r = this.services.invoke(proc, [], [], this, run);
			return andThen(r, (v) => this.services.fields.applyArgs(v, args, run, true));
		}
		const placed = place(contract ?? proc, args, named, value);
		return this.services.invoke(proc, placed.args, placed.rest, this, run);
	}

	/**
	 * A procedure reached through `Object` or a Variant (conformance case late_members). Only Public
	 * ones are; the wrong kind of access is error 450, and arguments a member has no place for go to
	 * the default member of the object it returns.
	 */
	private late(
		group: PropertyGroup,
		name: string,
		access: Access,
		args: readonly (Ref | null)[],
		named: NamedRefs | undefined,
		value: Value | undefined,
		run: RunContext,
	): MaybeValue {
		const call = (p: BoundProcedure, list: typeof args, v?: Value): MaybeValue => {
			const placed = place(p, list, v === undefined && list !== args ? undefined : named, v);
			return andThen(lateArguments(p, placed.args, run), (given) =>
				this.services.invoke(p, given, placed.rest, this, run),
			);
		};
		const proc = access === 'call' ? group.method : group.forAccess(access);
		if (proc) {
			if (proc.visibility !== 'public') throw new VbaRuntimeError(438);
			if (access !== 'get' || proc.params.length > 0 || args.length === 0)
				return call(proc, args, value);
			// A Sub has no result to index; a Function or Property Get runs first.
			if (proc.returnType === null) throw new VbaRuntimeError(451);
			return andThen(call(proc, []), (v) => this.services.fields.applyArgs(v, args, run, false));
		}
		const { method, get } = group;
		if (![method, get, group.let, group.set].some((p) => p?.visibility === 'public'))
			throw new VbaRuntimeError(438);
		if (access === 'let' && value) {
			// A Function given arguments runs, but its result is no place for the value.
			if (method && args.length > 0)
				return andThen(this.late(group, name, 'get', args, named, undefined, run), fail451);
			if (get) {
				if (get.visibility !== 'public') throw new VbaRuntimeError(438);
				const own = get.params.length > 0;
				return this.letThrough(() => call(get, own ? args : []), own ? [] : args, value, run);
			}
		}
		// A default member that is a Function, asked for without a name, has its own error.
		throw new VbaRuntimeError(name === '' && method ? 451 : 450);
	}

	/** `obj.P = value` with only a Property Get: the default member of the object it returns. */
	private letThrough(
		read: () => MaybeValue,
		args: readonly (Ref | null)[],
		value: Value,
		run: RunContext,
	): MaybeValue {
		const store = (v: Value): MaybeValue => {
			// The member returned may be the object itself: one more level, as a call is.
			run.guard.enter();
			return settle(
				() => this.services.fields.storeWithArgs(v, 'let', args, value, run, false),
				() => run.guard.leave(),
			);
		};
		return andThen(read(), (v) => {
			// Office asks once more for an object that is Nothing before it gives up.
			if (v.vt === 9 && v.v === null) return andThen(read(), store);
			return store(v);
		});
	}

	/** Whether the class, or the host object a form stands on, may have a member `name`. */
	hasMember(name: string): boolean {
		if (name === '') return this.module.defaultMember !== null;
		return this.base !== null || this.module.members.has(name.toLowerCase());
	}

	/** Whether `name` is a public variable. */
	hasField(name: string): boolean {
		const member = this.module.members.get(name.toLowerCase());
		return member !== undefined && !(member instanceof PropertyGroup) && member.kind === 'variable';
	}

	/** Something other than the statement that is running holds the object. */
	get shared(): boolean {
		return this.refs > 0 && !this.escaped;
	}

	/** Whether `name` is a public Sub or Function. */
	hasMethod(name: string): boolean {
		const group = this.module.members.get(name.toLowerCase());
		return group instanceof PropertyGroup && group.method?.visibility === 'public';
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

const fail451 = (): never => {
	throw new VbaRuntimeError(451);
};

/** The class instance a value holds (directly or through an interface view), else null. */
export function classInstanceOf(v: Value): ClassInstance | null {
	if (v.vt !== 9 || v.v === null) return null;
	const o = v.v;
	if (o instanceof ClassInstance) return o;
	const viewed = (o as { instance?: unknown }).instance;
	return viewed instanceof ClassInstance ? viewed : null;
}
