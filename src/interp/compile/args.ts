// Argument lists: evaluated left to right, synchronously until one argument answers with a
// Promise. Compiled procedures get references (ByRef) or temporaries (ByVal) placed on their
// parameters by the binder; library functions get values; late-bound members get references for
// plain variables (so ByRef works through `Object` and Variants too) and values otherwise.
import type { Argument, Expression } from '../../lang/index';
import { MISSING, type Ref, type Value } from '../../runtime/index';
import type { Binding, CallSite, ParamSymbol, StaticType } from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import type { NamedRefs } from '../objects/class-instance';
import type { Frame } from '../frame';
import { AutoNewCell, TempCell } from '../storage';
import type { Access, Compiler } from './types';
import { asCurrency } from './double-expression';
import { temp } from './variables';

export type Part<T> = (f: Frame) => MaybePromise<T>;

/** Runs parts in order; the result is synchronous unless a part returns a Promise. */
export function collect<T>(parts: readonly Part<T>[], f: Frame): MaybePromise<T[]> {
	const out: T[] = [];
	for (let i = 0; i < parts.length; i++) {
		const r = (parts[i] as Part<T>)(f);
		if (r instanceof Promise) return finish(parts, f, out, i, r);
		out[i] = r;
	}
	return out;
}

async function finish<T>(
	parts: readonly Part<T>[],
	f: Frame,
	out: T[],
	at: number,
	pending: Promise<T>,
): Promise<T[]> {
	out[at] = await pending;
	for (let i = at + 1; i < parts.length; i++) out[i] = await (parts[i] as Part<T>)(f);
	return out;
}

const NONE: Part<null> = () => null;

function tempOf(x: Compiler, e: Expression, copy: boolean, destination?: StaticType): Part<Ref> {
	const v = asCurrency(x, e, destination) ?? x.value(e);
	return (f) => {
		const r = v(f);
		if (r instanceof Promise) return r.then((y) => (copy ? temp(y) : new TempCell(y)));
		return copy ? temp(r) : new TempCell(r);
	};
}

export interface SiteArgs {
	readonly refs: (Ref | null)[];
	/** The ParamArray's elements: the caller's variables, temporaries, null where omitted. */
	readonly rest: (Ref | null)[];
}

/** The arguments of a call to a compiled procedure, as the binder matched them. */
export function siteArgs(
	x: Compiler,
	site: CallSite,
	params: readonly ParamSymbol[],
): (f: Frame) => MaybePromise<SiteArgs> {
	const parts: Part<Ref | null>[] = site.params.map((a, i) => {
		if (!a || !a.expression) return NONE;
		if (a.passing === 'ref') return x.ref(a.expression);
		return tempOf(x, a.expression, a.passing === 'temp', params[i]?.type);
	});
	const rest: Part<Ref | null>[] = site.rest.map((e, i) => {
		if (!e) return NONE;
		if (site.restPassing?.[i] !== 'ref') return tempOf(x, e, true);
		const ref = x.ref(e);
		// A Variant holds an As New variable's object, which reading it creates.
		return (f) =>
			andThen(ref(f), (r) => (r instanceof AutoNewCell ? andThen(r.ensure(f.run), () => r) : r));
	});
	if (rest.length === 0) {
		if (parts.length === 0) return () => ({ refs: [], rest: [] });
		return (f) => {
			const r = collect(parts, f);
			return r instanceof Promise ? r.then((refs) => ({ refs, rest: [] })) : { refs: r, rest: [] };
		};
	}
	const all: Part<Ref | null>[] = [...parts, ...rest];
	const n = parts.length;
	return (f) => {
		const r = collect(all, f);
		const split = (list: (Ref | null)[]): SiteArgs => ({
			refs: list.slice(0, n),
			rest: list.slice(n),
		});
		return r instanceof Promise ? r.then(split) : split(r);
	};
}

/** The arguments of a library call: values, undefined where omitted. */
export function libraryArgs(
	x: Compiler,
	site: CallSite,
): (f: Frame) => MaybePromise<{ args: (Value | undefined)[]; rest: Value[] }> {
	const parts: Part<Value | undefined>[] = site.params.map((a) =>
		a && a.expression ? x.value(a.expression) : () => undefined,
	);
	const all: Part<Value | undefined>[] = [
		...parts,
		...site.rest.map((e) => (e ? x.value(e) : () => MISSING)),
	];
	const n = parts.length;
	return (f) => {
		const r = collect(all, f);
		const split = (list: (Value | undefined)[]) => ({
			args: list.slice(0, n),
			rest: list.slice(n) as Value[],
		});
		return r instanceof Promise ? r.then(split) : split(r);
	};
}

export interface LateArgs {
	readonly refs: (Ref | null)[];
	readonly named: NamedRefs | undefined;
}

/** A host sees the current named value, even if another argument later changes it. */
function snapshot(part: Part<Ref | null>): Part<Ref | null> {
	return (f) =>
		andThen(part(f), (ref) => {
			if (!ref || ref instanceof TempCell) return ref;
			if (ref instanceof AutoNewCell)
				return andThen(ref.ensure(f.run), (value) => new TempCell(value));
			return new TempCell(ref.get());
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
): (f: Frame, internal?: boolean) => MaybePromise<LateArgs> {
	const names = args.map((a) => a.name?.name.toLowerCase());
	const parts: Part<Ref | null>[] = args.map((a) => {
		if (!a.value) return NONE;
		if (!a.byVal && x.isVariable(a.value)) return x.ref(a.value);
		return tempOf(x, a.value, true);
	});
	if (!names.some(Boolean)) {
		if (parts.length === 0) return () => ({ refs: [], named: undefined });
		return (f) => {
			const r = collect(parts, f);
			return r instanceof Promise
				? r.then((refs) => ({ refs, named: undefined }))
				: { refs: r, named: undefined };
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
	return (f, internal = false) => {
		const r = collect(internal ? parts : hostParts, f);
		return r instanceof Promise ? r.then(split) : split(r);
	};
}
