// Argument lists: evaluated left to right, synchronously until one argument answers with a
// Promise. Compiled procedures get references (ByRef) or temporaries (ByVal) placed on their
// parameters by the binder; library functions get values; late-bound members get references for
// plain variables (so ByRef works through `Object` and Variants too) and values otherwise.
import type { Argument, Expression } from '../../lang/index';
import { MISSING, type Ref, type Value } from '../../runtime/index';
import {
	VARIANT,
	isVariant,
	type Binding,
	type CallSite,
	type ParamSymbol,
	type StaticType,
} from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import type { NamedRefs } from '../objects/class-instance';
import type { Frame } from '../frame';
import {
	AutoNewCell,
	ElementRef,
	FieldRef,
	KeptElement,
	TempCell,
	read,
	standing,
} from '../storage';
import type { Access, Compiler, Eval, RefEval } from './types';
import { asCurrency } from './double-expression';
import type { Part } from './collect';
import { inVariant, locked, unlocking } from './locked';
import { splitList, type Item } from './deferred';
import { callsCode, collector } from './held';
import { temp } from './variables';

const NONE: Part<null> = () => null;

/** The `rest` of a call that gives no ParamArray anything; nobody writes to it. */
const NO_REST: readonly never[] = [];

function tempOf(x: Compiler, e: Expression, copy: boolean, destination?: StaticType): Part<Ref> {
	const v = asCurrency(x, e, destination) ?? x.value(e);
	return (f) => {
		const r = v(f);
		if (r instanceof Promise) return r.then((y) => (copy ? temp(y) : new TempCell(y)));
		return copy ? temp(r) : new TempCell(r);
	};
}

/** The variable `e` names. One declared As New gets its object by being an argument at all. */
function made(x: Compiler, e: Expression): RefEval {
	const ref = x.ref(e);
	if (x.ctx.typeOf(e).kind === 'scalar') return ref;
	return (f) =>
		andThen(ref(f), (r) =>
			r instanceof AutoNewCell || r instanceof ElementRef || r instanceof FieldRef
				? andThen(read(r, f.run), () => r)
				: r,
		);
}

/** Library parameters that are Variants: an element given to one locks the array it is in. */
const TAKES_VARIANT: Readonly<Record<string, readonly number[]>> = {
	Left: [0],
	Right: [0],
	Mid: [0],
	Round: [0],
	IIf: [1, 2],
};

/** Evaluates an argument list: its calls in order, then the variables they may have changed. */
function listed<T extends Value | Ref | null | undefined>(
	x: Compiler,
	items: readonly Item<T>[],
	intoArray = false,
): (f: Frame) => MaybePromise<T[]> {
	const split = splitList(x, items);
	if (!split) {
		const listOf = collector(
			x.ctx,
			items.map((i) => i.compile()),
			items.map((i) => i.source),
			intoArray,
		);
		return items.some((i) => i.source && inVariant(x, i.source)) ? unlocking(listOf) : listOf;
	}
	const ran = collector<T | Value>(x.ctx, split.parts, split.sources, intoArray);
	return unlocking((f) => andThen(ran(f), (list) => split.finish(f, list)));
}

/** An array no variable holds (`c(1)(2)` of a Collection) is the call's own. */
const keptOf = (r: ElementRef): ElementRef =>
	r.inVariant && !r.array.owned ? r : new KeptElement(r.array, r.at, r.inVariant);

export interface SiteArgs {
	readonly refs: (Ref | null)[];
	/** The ParamArray's elements: the caller's variables, temporaries, null where omitted. */
	readonly rest: readonly (Ref | null)[];
}

/** The arguments of a call to a compiled procedure, as the binder matched them. */
export function siteArgs(
	x: Compiler,
	site: CallSite,
	params: readonly ParamSymbol[],
): (f: Frame) => MaybePromise<SiteArgs> {
	const items: Item<Ref | null>[] = site.params.map((a, i) => {
		const e = a?.expression;
		if (!a || !e) return { source: null, reads: 'now', compile: () => NONE };
		if (a.passing === 'ref') {
			const locks = isVariant(params[i]?.type ?? VARIANT) && inVariant(x, e);
			const compile = () => (locks ? locked(made(x, e)) : made(x, e));
			return { source: e, reads: 'place', compile };
		}
		const compile = () => tempOf(x, e, a.passing === 'temp', params[i]?.type);
		return { source: e, reads: 'late', compile };
	});
	const rest: Item<Ref | null>[] = site.rest.map((e, i) => {
		if (!e) return { source: null, reads: 'now', compile: () => NONE };
		if (site.restPassing?.[i] !== 'ref')
			return { source: e, reads: 'now', compile: () => tempOf(x, e, true) };
		const compile = (): Part<Ref | null> => {
			const ref = made(x, e);
			if (!callsCode(x.ctx, site.rest.slice(i + 1), undefined)) return ref;
			// Another argument may erase the array: the element keeps what it had, unless a Variant.
			return (f) => andThen(ref(f), (r) => (r instanceof ElementRef ? keptOf(r) : r));
		};
		return { source: e, reads: 'now', compile };
	});
	if (rest.length === 0) {
		if (items.length === 0) return () => ({ refs: [], rest: NO_REST });
		const listOf = listed(x, items);
		return (f) => {
			const r = listOf(f);
			return r instanceof Promise
				? r.then((refs) => ({ refs, rest: NO_REST }))
				: { refs: r, rest: NO_REST };
		};
	}
	const n = items.length;
	const listOf = listed(x, [...items, ...rest]);
	return (f) => {
		const r = listOf(f);
		const split = (list: (Ref | null)[]): SiteArgs => ({
			refs: list.slice(0, n),
			rest: list.slice(n),
		});
		return r instanceof Promise ? r.then(split) : split(r);
	};
}

interface LibraryArgs {
	readonly args: readonly (Value | undefined)[];
	readonly rest: readonly Value[];
}

/** The arguments of a library call: values, undefined where omitted. */
export function libraryArgs(
	x: Compiler,
	name: string,
	site: CallSite,
): (f: Frame) => MaybePromise<LibraryArgs> {
	const all = [...site.params.map((a) => a?.expression), ...site.rest];
	const calls = (i: number): boolean => callsCode(x.ctx, all.slice(i + 1), undefined);
	const params: Item<Value | Ref | undefined>[] = site.params.map((a, i) => {
		const e = a?.expression;
		if (e && TAKES_VARIANT[name]?.includes(i) && inVariant(x, e) && calls(i))
			return { source: e, reads: 'now', compile: () => locked(x.ref(e)) };
		return { source: e, reads: 'late', compile: () => (e ? x.value(e) : () => undefined) };
	});
	// A ParamArray stands for the caller's variables, but takes any other value where it stands.
	const rest: Item<Value | Ref | undefined>[] = site.rest.map((e, i) => {
		if (!e || !inVariant(x, e) || !calls(site.params.length + i))
			return { source: e, reads: 'place', compile: () => (e ? x.value(e) : () => MISSING) };
		const ref = x.ref(e);
		const compile = (): Part<Ref> => (f) =>
			andThen(ref(f), (r) => (r instanceof ElementRef ? keptOf(r) : r));
		return { source: e, reads: 'now', compile };
	});
	const n = params.length;
	const listOf = listed(x, [...params, ...rest], name === 'Array');
	const places = [...params, ...rest].some((i) => i.reads === 'now');
	const valueOf = (r: Value | Ref | undefined): Value | undefined => {
		if (!r || !('get' in r)) return r;
		return r instanceof KeptElement ? (r.left() ?? r).get() : r.get();
	};
	const split = (list: (Value | Ref | undefined)[]): LibraryArgs => {
		// Only a part that stands where it is (`now`) gives a place instead of its value.
		const given = places ? list.map(valueOf) : (list as (Value | undefined)[]);
		if (rest.length === 0) return { args: given, rest: NO_REST };
		return { args: given.slice(0, n), rest: given.slice(n) as Value[] };
	};
	return (f) => {
		const r = listOf(f);
		return r instanceof Promise ? r.then(split) : split(r);
	};
}

/** The values of a Print list: its calls in order, then its variables. */
export function valueList(
	x: Compiler,
	list: readonly (Expression | null | undefined)[],
): (f: Frame) => MaybePromise<(Value | undefined)[]> {
	return listed<Value | undefined>(
		x,
		list.map((e) => ({
			source: e,
			reads: 'place',
			compile: () => (e ? x.value(e) : () => undefined),
		})),
	);
}

export interface LateArgs {
	readonly refs: (Ref | null)[];
	readonly named: NamedRefs | undefined;
}

export const allRefs = ({ refs, named }: LateArgs): readonly (Ref | null)[] =>
	named ? [...refs, ...named.values()] : refs;

/** A host sees the current named value, even if another argument later changes it. */
function snapshot(part: Part<Ref | null>): Part<Ref | null> {
	return (f) =>
		andThen(part(f), (ref) => {
			if (!ref || ref instanceof TempCell) return ref;
			return andThen(read(ref, f.run), (value) => new TempCell(value));
		});
}

/** A typed interface has a parameter order even though the implementing
 * procedure is chosen at run time. An Object call keeps source order. */
export function memberArguments(
	x: Compiler,
	binding: Binding | undefined,
	access: Access,
	args: readonly Argument[],
): readonly Argument[] {
	if (
		binding?.kind !== 'member' ||
		binding.objectType.kind !== 'object' ||
		!binding.objectType.classModule ||
		!args.some((a) => a.name)
	)
		return args;
	const group = x.ctx.program
		.module(binding.objectType.classModule)
		?.groups.get(binding.name.toLowerCase());
	const proc = group?.forAccess(access);
	if (!proc) return args;
	const rank = new Map(proc.params.map((p, i) => [p.name.toLowerCase(), i]));
	const order = (a: Argument) =>
		a.name ? (rank.get(a.name.name.toLowerCase()) ?? proc.params.length) : -1;
	return [...args].sort((a, b) => order(a) - order(b));
}

/** Evaluate arguments in source order before matching names to formal parameters. */
export function lateArgs(
	x: Compiler,
	args: readonly Argument[],
	/** The value of a Let or Set, which runs after them. */
	value?: Eval,
): (f: Frame, internal?: boolean) => MaybePromise<LateArgs> {
	const names = args.map((a) => a.name?.name.toLowerCase());
	let keeps = false;
	const parts: Part<Ref | null>[] = args.map((a, i) => {
		if (!a.value) return NONE;
		if (!a.byVal && x.isVariable(a.value)) {
			const ref = made(x, a.value);
			const later = args.slice(i + 1).map((b) => b.value);
			if (!inVariant(x, a.value) || !callsCode(x.ctx, later, value)) return ref;
			keeps = true;
			return (f) => andThen(ref(f), (r) => (r instanceof ElementRef ? keptOf(r) : r));
		}
		return tempOf(x, a.value, true);
	});
	const sources = args.map((a) => a.value);
	if (!names.some(Boolean)) {
		if (parts.length === 0) return () => ({ refs: [], named: undefined });
		const listOf = collector(x.ctx, parts, sources);
		return (f) => {
			const r = listOf(f);
			const given = (refs: (Ref | null)[]): LateArgs => {
				if (keeps) for (let i = 0; i < refs.length; i++) refs[i] = standing(refs[i] ?? null);
				return { refs, named: undefined };
			};
			return r instanceof Promise ? r.then(given) : given(r);
		};
	}
	const hostParts = parts.map((part, i) => (names[i] ? snapshot(part) : part));
	const split = (list: (Ref | null)[]): LateArgs => {
		const refs: (Ref | null)[] = [];
		const named = new Map<string, Ref>();
		list.forEach((ref, i) => {
			const name = names[i];
			if (name) named.set(name, ref ?? new TempCell(MISSING));
			else refs.push(ref);
		});
		return { refs, named };
	};
	const internalList = collector(x.ctx, parts, sources);
	const hostList = collector(x.ctx, hostParts, sources);
	return (f, internal = false) => {
		const r = internal ? internalList(f) : hostList(f);
		return r instanceof Promise ? r.then(split) : split(r);
	};
}
