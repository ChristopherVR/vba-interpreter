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

export interface MemberDef<S> {
	/** Property Get, or a Function's result. */
	get?(self: S, args: readonly Value[]): MaybePromise<Value>;
	let?(self: S, args: readonly Value[], value: Value): MaybePromise<void>;
	set?(self: S, args: readonly Value[], value: VObj): MaybePromise<void>;
	/** A method; when absent, a call falls back to `get` (a Function called as a statement). */
	call?(self: S, args: readonly Value[]): MaybePromise<Value>;
	/**
	 * Parameter names in order, so named arguments can be placed (`What:=`). More arguments than
	 * parameters raise 450.
	 */
	params?: readonly string[];
	/** How many leading parameters are required; fewer arguments raise 450 (wrong number). */
	required?: number;
}

export interface ClassDef<S> {
	readonly name: string;
	readonly members: Readonly<Record<string, MemberDef<S>>>;
	/** The default member's name (`obj(1)` is `obj.Item(1)` for "Item"). */
	readonly defaultMember?: string;
	enumerate?(self: S): Iterable<Value> | AsyncIterable<Value>;
	identity?(self: S): unknown;
	connect?(self: S, sink: EventSink): () => void;
}

/** Places named arguments after the positional ones by parameter name (error 448 if unknown). */
export function placeArgs(
	args: readonly Value[],
	named: NamedArgs | undefined,
	params: readonly string[] | undefined,
): Value[] {
	if (!named || named.size === 0) return [...args];
	if (!params) throw new VbaRuntimeError(446);
	const out = [...args];
	for (const [name, value] of named) {
		const i = params.findIndex((p) => p.toLowerCase() === name.toLowerCase());
		if (i < 0) throw new VbaRuntimeError(448);
		while (out.length <= i) out.push(MISSING);
		out[i] = value;
	}
	return out;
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
	const lookup = (name: string): MemberDef<S> => {
		const key = name === '' ? def.defaultMember?.toLowerCase() : name.toLowerCase();
		const member = key === undefined ? undefined : table.get(key);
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
				if (!m.get) throw new VbaRuntimeError(m.let || m.set ? 394 : 438);
				return m.get(state, checkArity(m, placeArgs(args, named, m.params)));
			},
			let(name, args, value) {
				const m = lookup(name);
				if (!m.let) throw new VbaRuntimeError(m.get ? 383 : 438);
				return m.let(state, args, value);
			},
			set(name, args, value) {
				const m = lookup(name);
				if (!m.set) throw new VbaRuntimeError(m.get || m.let ? 383 : 438);
				return m.set(state, args, value);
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
