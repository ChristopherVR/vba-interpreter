// Let assignment of objects ([MS-VBAL] 5.4.3.8), the rules both executors share, as Office runs
// them:
// - A place that is not declared as an object (a Variant or typed variable, an array element, a
//   UDT field, a function's result, a class's field) stores the object's default member read
//   once (`letValue`). A default member that returns an object leaves that object: a Variant
//   keeps it, a typed place converts it (reading its default member in turn).
// - A place declared as an object (`As Object`, `As Class`, `As New Class`) assigns the default
//   member of the object it holds, given the right-hand side as it is (`letDefault`).
// - A member that has no Let (error 383 from a host, 451 from a class) whose Get returns an object
//   assigns that object's default member instead (`letMember`): Excel's `ActiveCell = 5`, and a
//   default member that only returns an object.
// - A Property Let of a class receives the right-hand side as it is; a host object's Let receives
//   what a variable would store (`hostLet`), so a Dictionary item keeps the object a default
//   member returns, as in Office.
import { VbaRuntimeError } from './errors';
import type { Awaits, MaybePromise, NamedArgs, VbaObject } from './host';
import type { Ref } from './ref';
import { MAX_DEFAULT_DEPTH, resolveDefaultMaybe } from './scalar';
import { VT, type Value } from './value';

/**
 * How a place takes a Let: declared as an object (its object's default member is assigned), as a
 * Variant (it keeps an object's default member read once), or as any other type (it converts the
 * value to its simple value).
 */
export type LetPlace = 'object' | 'variant' | 'typed';

/** The {@link LetPlace} of a declared `VT.*` type. */
export const letPlaceOf = (vt: number): LetPlace =>
	vt === VT.Object ? 'object' : vt === VT.Variant ? 'variant' : 'typed';

/**
 * How `letMember` reaches an object's members. Executors whose own objects take something other
 * than values as arguments (references, for ByRef) supply their own; the default is the host
 * object protocol.
 */
export interface LetPort<A> {
	let(o: VbaObject, name: string, args: readonly A[], value: Value): MaybePromise<unknown>;
	get(o: VbaObject, name: string, args: readonly A[]): MaybePromise<Value>;
	/** Sees a default member's Promise before it is waited for. */
	readonly awaits?: Awaits;
	/** Whether `let` itself tried the default member of what the member returns. */
	settled?(o: VbaObject): boolean;
}

/**
 * A Let to a host object's member: the member receives the right-hand side's {@link letValue}
 * (an executor's own class instances take the right-hand side as it is instead).
 */
export function hostLet(
	o: VbaObject,
	name: string,
	args: readonly Value[],
	value: Value,
	/** Sees the value the host receives first (an executor marks the objects a host keeps). */
	keep?: (v: Value) => void,
	named?: NamedArgs,
	awaits?: Awaits,
): MaybePromise<void> {
	const put = (v: Value): MaybePromise<void> => {
		keep?.(v);
		const r = named ? o.let(name, args, v, named) : o.let(name, args, v);
		return r instanceof Promise ? (awaits?.(r) ?? r) : r;
	};
	const v = letValue(value);
	return v instanceof Promise ? (awaits?.(v) ?? v).then(put) : put(v);
}

/**
 * The host object protocol as a {@link LetPort}, every object taking the right-hand side as it is
 * (the Let of a value already read, or of an executor's own object).
 */
export const protocolPort: LetPort<Value> = {
	let: (o, name, args, value) => o.let(name, args, value),
	get: (o, name, args) => o.get(name, args),
};

/** Errors meaning "this member has no Let": 383 (read-only host property), 451 (no Property Let). */
const NO_LET: ReadonlySet<number> = new Set([383, 451]);

/**
 * The value a Let stores in a place that is not declared as an object: an object's default member
 * read once, which may itself be an object (error 91 for Nothing, 438 for an object without a
 * default member, 450 for one whose default member needs arguments).
 */
export function letValue(v: Value): MaybePromise<Value> {
	if (v.vt !== 9) return v;
	if (v.v === null) throw new VbaRuntimeError(91);
	return v.v.get('', []);
}

/**
 * `o.name(args) = value`, falling back to the default member of what the member returns when it
 * has no Let of its own, up to {@link MAX_DEFAULT_DEPTH} objects deep.
 */
export function letMember<A = Value>(
	o: VbaObject,
	name: string,
	args: readonly A[],
	value: Value,
	port: LetPort<A> = protocolPort as unknown as LetPort<A>,
	depth = 0,
): MaybePromise<void> {
	const throughResult = (e: unknown): MaybePromise<void> => {
		if (!(e instanceof VbaRuntimeError) || !NO_LET.has(e.number) || depth >= MAX_DEFAULT_DEPTH)
			throw e;
		if (port.settled?.(o)) throw e;
		const got = port.get(o, name, args);
		const assign = (target: Value): MaybePromise<void> => {
			if (target.vt !== 9 || target.v === null) throw e;
			return letMember(target.v, '', [], value, port, depth + 1);
		};
		return got instanceof Promise ? got.then(assign) : assign(got);
	};
	let r: MaybePromise<unknown>;
	try {
		r = port.let(o, name, args, value);
	} catch (e) {
		return throughResult(e);
	}
	return r instanceof Promise ? r.then(() => undefined, throughResult) : undefined;
}

/**
 * A Let to a place declared as an object: the default member of the object it holds takes the
 * value as it is (error 91 for Nothing, 424 for a place that holds no object).
 */
export function letDefault<A = Value>(
	target: Value,
	value: Value,
	port?: LetPort<A>,
): MaybePromise<void> {
	if (target.vt !== 9) throw new VbaRuntimeError(424);
	if (target.v === null) throw new VbaRuntimeError(91);
	return letMember<A>(target.v, '', [], value, port);
}

/**
 * A Let into a place of the given kind: through the default member of its object, the value's
 * {@link letValue}, or its simple value (default members that answer later are awaited, so the
 * place's own conversion never meets one).
 */
export function letInto<A = Value>(
	place: Ref,
	kind: LetPlace,
	value: Value,
	port?: LetPort<A>,
): MaybePromise<void> {
	if (kind === 'object') return letDefault<A>(place.get(), value, port);
	if (value.vt !== 9) {
		place.set(value);
		return undefined;
	}
	const v = kind === 'variant' ? letValue(value) : resolveDefaultMaybe(value, 0, port?.awaits);
	if (v instanceof Promise)
		return (port?.awaits?.(v) ?? v).then((x) => {
			place.set(x);
		});
	place.set(v);
	return undefined;
}
