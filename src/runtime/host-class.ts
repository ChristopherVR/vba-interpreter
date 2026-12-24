// A helper for writing host objects: declare members once, get case-insensitive dispatch,
// error 438 for unknown members, 450 for a wrong kind of access, named-argument mapping and a
// default member. Object models (Excel, Word, ...) and the test host build on it.
import { VbaRuntimeError } from './errors';
import {
	noMember,
	type EventSink,
	type MaybePromise,
	type NamedArgs,
	type VbaObject,
} from './host';
import { MISSING, type Value, type VObj } from './value';

/**
 * One member of a {@link ClassDef}: the accessors it supports, each given the object's state
 * `self`. A missing accessor raises error 438 when the member has no other access, else 394
 * (Get of a write-only property) or 383 (Let or Set of a read-only property).
 */
export interface MemberDef<S> {
	/** Property Get, or a Function's result. */
	get?(self: S, args: readonly Value[]): MaybePromise<Value>;
	/** Property Let: `obj.Name(args) = value`. */
	let?(self: S, args: readonly Value[], value: Value): MaybePromise<void>;
	/** Property Set: `Set obj.Name(args) = object`. */
	set?(self: S, args: readonly Value[], value: VObj): MaybePromise<void>;
	/**
	 * A method; when absent, a call falls back to `get` (a Function called as a statement). A member
	 * with only `call` also runs when its value is read (`a = d.RemoveAll`).
	 */
	call?(self: S, args: readonly Value[]): MaybePromise<Value>;
	/**
	 * Parameter names in order, so named arguments can be placed (`What:=`). More arguments than
	 * parameters raise 450.
	 */
	params?: readonly string[];
	/** How many leading parameters are required; fewer arguments raise 450 (wrong number). */
	required?: number;
}

/** The declaration of a host class for {@link hostClass}. `S` is the state of each object. */
export interface ClassDef<S> {
	/** The class name `TypeName` returns. */
	readonly name: string;
	/** The members by name; lookups ignore case. */
	readonly members: Readonly<Record<string, MemberDef<S>>>;
	/** The default member's name (`obj(1)` is `obj.Item(1)` for "Item"). */
	readonly defaultMember?: string;
	/** The items of `For Each`; without it `For Each` raises error 438. */
	enumerate?(self: S): Iterable<Value> | AsyncIterable<Value>;
	/** The identity `Is` compares (see {@link VbaObject}). */
	identity?(self: S): unknown;
	/** Subscribes a sink to the object's events; returns the function that unsubscribes. */
	connect?(self: S, sink: EventSink): () => void;
}

/**
 * Places named arguments after the positional ones by parameter name, filling gaps with
 * {@link MISSING}. Error 448 for an unknown name, 446 when the member declares no parameters.
 */
export function placeArgs(
	args: readonly Value[],
	named: NamedArgs | undefined,
	params: readonly string[] | undefined,
): Value[] {
	return placeArguments(args, named, params, MISSING);
}

/** Place named call arguments without changing the caller's representation.
 * Executors pass references here, and hosts use the value-only `placeArgs` wrapper.
 * Supply the number of leading `required` parameters to check VBA class calls
 * with named arguments. Exclude any ParamArray and the final Let/Set value. */
export function placeArguments<T>(
	args: readonly T[],
	named: ReadonlyMap<string, T> | undefined,
	params: readonly string[] | undefined,
	missing: T,
	required?: number,
): T[] {
	if (!named || named.size === 0) return [...args];
	if (!params) throw new VbaRuntimeError(446);
	const out = [...args];
	const slots = new Map<string, number>();
	params.forEach((param, i) => {
		const key = param.toLowerCase();
		if (!slots.has(key)) slots.set(key, i);
	});
	let overlap = false;
	for (const [name, value] of named) {
		const i = slots.get(name.toLowerCase());
		if (i === undefined) throw new VbaRuntimeError(448);
		if (i < args.length && args[i] !== missing) overlap = true;
		while (out.length <= i) out.push(missing);
		out[i] = value;
	}
	if (required !== undefined) {
		// Excel checks unknown names first. A required slot skipped by name
		// gives 450, an explicit omission or too few arguments gives 449.
		if (required > params.length || args.length + named.size < required)
			throw new VbaRuntimeError(449);
		for (let i = 0; i < required; i++)
			if (i >= out.length || out[i] === missing)
				throw new VbaRuntimeError(i < args.length ? 449 : 450);
		if (overlap) throw new VbaRuntimeError(448);
	}
	return out;
}

/** The default member of `v` with `args`; error 450 when `v` is not an object. */
function indexDefault(v: Value, args: readonly Value[]): MaybePromise<Value> {
	if (v.vt !== 9) throw new VbaRuntimeError(450);
	if (v.v === null) throw new VbaRuntimeError(91);
	return v.v.get('', args);
}

/** Error 450 (wrong number of arguments) when `args` does not fit the member's parameters. */
function checkArity<S>(m: MemberDef<S>, args: readonly Value[]): readonly Value[] {
	if ((m.params && args.length > m.params.length) || args.length < (m.required ?? 0))
		throw new VbaRuntimeError(450);
	return args;
}

/** Builds host objects of one class: `const make = hostClass(def); const obj = make(state)`. */
export function hostClass<S>(def: ClassDef<S>): (state: S) => VbaObject {
	const table = new Map<string, MemberDef<S>>();
	for (const [name, member] of Object.entries(def.members)) table.set(name.toLowerCase(), member);
	// The declared spelling, the usual one, is found without folding its case.
	for (const name of Object.keys(def.members))
		if (!table.has(name)) table.set(name, table.get(name.toLowerCase()) as MemberDef<S>);
	const defaultMember = def.defaultMember && table.get(def.defaultMember.toLowerCase());
	const lookup = (name: string): MemberDef<S> => {
		const member = name === '' ? defaultMember : (table.get(name) ?? table.get(name.toLowerCase()));
		if (!member) {
			if (name === '') throw new VbaRuntimeError(438);
			return noMember(name);
		}
		return member;
	};
	return (state: S): VbaObject => {
		const obj: VbaObject = {
			typeName: () => def.name,
			get(name, args, named) {
				const m = lookup(name);
				if (!m.get) {
					if (m.let || m.set) throw new VbaRuntimeError(394);
					// `a = d.RemoveAll`: a method used for its value runs, and gives Empty.
					if (m.call) return m.call(state, checkArity(m, placeArgs(args, named, m.params)));
					throw new VbaRuntimeError(438);
				}
				// A property declared without parameters, given arguments: they go to the default
				// member of what it returns (`folder.Files("a.txt")` is `folder.Files.Item("a.txt")`).
				if (m.params?.length === 0 && args.length > 0 && !named?.size) {
					const v = m.get(state, []);
					return v instanceof Promise
						? v.then((x) => indexDefault(x, args))
						: indexDefault(v, args);
				}
				return m.get(state, checkArity(m, placeArgs(args, named, m.params)));
			},
			let(name, args, value, named) {
				const m = lookup(name);
				if (!m.let) throw new VbaRuntimeError(m.get ? 383 : 438);
				return m.let(state, placeArgs(args, named, m.params), value);
			},
			set(name, args, value, named) {
				const m = lookup(name);
				if (!m.set) throw new VbaRuntimeError(m.get || m.let ? 383 : 438);
				return m.set(state, placeArgs(args, named, m.params), value);
			},
			call(name, args, named) {
				const m = lookup(name);
				const placed = checkArity(m, placeArgs(args, named, m.params));
				if (m.call) return m.call(state, placed);
				if (m.get) return m.get(state, placed);
				throw new VbaRuntimeError(438);
			},
		};
		if (def.enumerate)
			obj.enumerate = () => (def.enumerate as NonNullable<typeof def.enumerate>)(state);
		if (def.identity)
			obj.identity = () => (def.identity as NonNullable<typeof def.identity>)(state);
		if (def.connect)
			obj.connect = (sink) => (def.connect as NonNullable<typeof def.connect>)(state, sink);
		return obj;
	};
}
