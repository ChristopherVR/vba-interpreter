// Library functions read an object argument's default member synchronously (`scalar`,
// `inspected`). An object that may answer with a Promise is asked here first, once, and the
// function receives a stand-in that repeats the answer, so every function keeps its own rules
// about what it reads and which error it raises.
import { VbaArray } from './array';
import type { Awaits, MaybePromise, NamedArgs, VbaObject } from './host';
import { MAX_DEFAULT_DEPTH } from './scalar';
import { VT, type Value } from './value';

/** Functions that look at an object itself, or pass it on, and never read its default member. */
const UNREAD: ReadonlySet<string> = new Set([
	'cvar',
	'array',
	'callbyname',
	'createobject',
	'dimarray',
	'ismissing',
	'isobject',
	'lbound',
	'load',
	'typename',
	'ubound',
	'unload',
]);

/** Members of the runtime's own objects that read their arguments, as `class.member`. */
const MEMBERS: ReadonlySet<string> = new Set([
	'collection.',
	'collection.item',
	'collection.remove',
	'debug.assert',
	'err.raise',
]);

/** Functions that read the default member of each element of an array argument. */
const ELEMENTS: ReadonlySet<string> = new Set(['filter', 'join']);

/** Whether `name` reads the default member of argument `index` (counted over all arguments). */
export function readsDefault(name: string, index: number): boolean {
	const key = name.toLowerCase();
	if (key.includes('.')) return key === 'collection.add' ? index > 0 : MEMBERS.has(key);
	if (key === 'iif' || key === 'choose') return index === 0;
	if (key === 'switch') return index % 2 === 0;
	return !UNREAD.has(key);
}

type Argument = Value | undefined;

/** Whether an argument is an object or an array: nothing else has a default member to read. */
const mayAnswer = (v: Argument): boolean => v?.vt === 9 || v?.vt === 8192;

/**
 * The arguments of library function `name` with the default members it will read answered. The
 * same list, synchronously, when `mayWait` accepts none of the objects in it.
 * `awaits` sees each default member's Promise before it is waited for.
 */
export function settleArguments<A extends Argument>(
	name: string,
	args: readonly A[],
	mayWait: (o: VbaObject) => boolean,
	offset = 0,
	awaits?: Awaits,
): MaybePromise<readonly A[]> {
	// Most calls pass plain values only: they cost no look at the name.
	if (!args.some(mayAnswer)) return args;
	const elements = ELEMENTS.has(name.toLowerCase());
	const waits = (v: Argument, i: number): boolean => {
		if (v?.vt === 8192)
			return elements && v.v.elemVt === VT.Variant && v.v.values().some((x) => waits(x, 0));
		return v?.vt === 9 && v.v !== null && mayWait(v.v) && readsDefault(name, i + offset);
	};
	if (!args.some(waits)) return args;
	const given = (v: Value): MaybePromise<Value> => {
		if (v.vt !== 8192) return answered(v, 0, awaits);
		const items = settleArguments(name, v.v.values(), mayWait, 0, awaits);
		return items instanceof Promise
			? items.then((list) => arrayLike(v.v, list))
			: arrayLike(v.v, items);
	};
	const out = [...args];
	const from = (start: number): MaybePromise<readonly A[]> => {
		for (let i = start; i < out.length; i++) {
			if (!waits(out[i], i)) continue;
			const answer = given(out[i] as Value);
			if (answer instanceof Promise)
				return answer.then((v) => {
					out[i] = v as A;
					return from(i + 1);
				});
			out[i] = answer as A;
		}
		return out;
	};
	return from(0);
}

/** The runtime's own objects (Collection, Err, Debug) by the class name `MEMBERS` gives them. */
const OWN = new WeakMap<VbaObject, string>();

/** Marks one of the runtime's own objects, whose members read their arguments synchronously. */
export function ownObject(o: VbaObject, className: string): VbaObject {
	OWN.set(o, className);
	return o;
}

export interface MemberArguments {
	readonly args: readonly Value[];
	readonly named: NamedArgs | undefined;
}

/** {@link settleArguments} for a member call; any object but the runtime's own reads for itself. */
export function settleMember(
	o: VbaObject,
	member: string,
	call: MemberArguments,
	mayWait: (o: VbaObject) => boolean,
	awaits?: Awaits,
): MaybePromise<MemberArguments> {
	if (!call.named && !call.args.some(mayAnswer)) return call;
	const owner = OWN.get(o);
	if (owner === undefined) return call;
	// `c.Add o`: the Item, which Add stores as it is, is usually the only object.
	const keeps = owner === 'collection' && member.toLowerCase() === 'add';
	if (keeps && !call.named && !call.args.some((v, i) => i > 0 && mayAnswer(v))) return call;
	const name = `${owner}.${member}`;
	const positional = settleArguments(name, call.args, mayWait, 0, awaits);
	const rest = (args: readonly Value[]): MaybePromise<MemberArguments> => {
		const names = call.named ? [...call.named.keys()].filter((n) => n !== 'item') : [];
		if (!call.named || names.length === 0) return { args, named: call.named };
		const read = names.map((n) => call.named?.get(n) as Value);
		// Only Collection.Add keeps an argument as an object, its Item.
		const values = settleArguments(name, read, mayWait, 1, awaits);
		const join = (list: readonly Value[]): MemberArguments => {
			const named = new Map(call.named);
			names.forEach((n, i) => named.set(n, list[i] as Value));
			return { args, named };
		};
		return values instanceof Promise ? values.then(join) : join(values);
	};
	return positional instanceof Promise ? positional.then(rest) : rest(positional);
}

/** A Variant array of the shape of `a` holding `values`. */
function arrayLike(a: VbaArray, values: readonly Value[]): Value {
	const bounds = Array.from({ length: a.rank }, (_, i) => ({
		lo: a.lbound(i + 1),
		hi: a.ubound(i + 1),
	}));
	const copy = new VbaArray(VT.Variant, bounds);
	values.forEach((v, i) => (copy.slots[i] = v));
	return { vt: 8192, v: copy };
}

/** `v` with its default member read: an object that repeats the value or the error it gave. */
function answered(v: Value, depth: number, awaits: Awaits | undefined): MaybePromise<Value> {
	if (v.vt !== 9 || v.v === null || depth > MAX_DEFAULT_DEPTH) return v;
	const o = v.v;
	const failed = (error: unknown): Value =>
		repeating(o, () => {
			throw error;
		});
	const given = (r: Value): MaybePromise<Value> => {
		const next = answered(r, depth + 1, awaits);
		return next instanceof Promise
			? next.then((value) => repeating(o, () => value))
			: repeating(o, () => next);
	};
	try {
		const r = o.get('', []);
		return r instanceof Promise ? (awaits?.(r) ?? r).then(given).catch(failed) : given(r);
	} catch (error) {
		return failed(error);
	}
}

function repeating(o: VbaObject, answer: () => Value): Value {
	const stand: VbaObject = {
		typeName: () => o.typeName(),
		get: (name, args, named) =>
			name === '' && args.length === 0 ? answer() : o.get(name, args, named),
		let: (name, args, value, named) => o.let(name, args, value, named),
		set: (name, args, value, named) => o.set(name, args, value, named),
		call: (name, args, named) => o.call(name, args, named),
		identity: () => o.identity?.() ?? o,
	};
	return { vt: 9, v: stand };
}
