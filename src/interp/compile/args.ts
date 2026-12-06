// Argument lists: evaluated left to right, synchronously until one argument answers with a
// Promise. Compiled procedures get references (ByRef) or temporaries (ByVal) placed on their
// parameters by the binder; library functions get values; late-bound members get references for
// plain variables (so ByRef works through `Object` and Variants too) and values otherwise.
import type { Argument, Expression } from '../../lang/index';
import { MISSING, type NamedArgs, type Ref, type Value } from '../../runtime/index';
import type { CallSite } from '../../semantic/index';
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';
import { TempCell } from '../storage';
import type { Compiler } from './types';
import { temp } from './variables';

export type Part<T> = (f: Frame) => MaybePromise<T>;

/** Runs parts in order; the result is synchronous unless a part returns a Promise. */
export function collect<T>(parts: readonly Part<T>[], f: Frame): MaybePromise<T[]> {
	const out: T[] = new Array<T>(parts.length);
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

function tempOf(x: Compiler, e: Expression, copy: boolean): Part<Ref> {
	const v = x.value(e);
	return (f) => {
		const r = v(f);
		if (r instanceof Promise) return r.then((y) => (copy ? temp(y) : new TempCell(y)));
		return copy ? temp(r) : new TempCell(r);
	};
}

export interface SiteArgs {
	readonly refs: (Ref | null)[];
	readonly rest: Value[];
}

/** The arguments of a call to a compiled procedure, as the binder matched them. */
export function siteArgs(x: Compiler, site: CallSite): (f: Frame) => MaybePromise<SiteArgs> {
	const parts: Part<Ref | null>[] = site.params.map((a) => {
		if (!a || !a.expression) return NONE;
		if (a.passing === 'ref') return x.ref(a.expression);
		return tempOf(x, a.expression, a.passing === 'temp');
	});
	const rest: Part<Value>[] = site.rest.map((e) => (e ? x.value(e) : () => MISSING));
	if (rest.length === 0) {
		if (parts.length === 0) return () => ({ refs: [], rest: [] });
		return (f) => {
			const r = collect(parts, f);
			return r instanceof Promise ? r.then((refs) => ({ refs, rest: [] })) : { refs: r, rest: [] };
		};
	}
	const all: Part<Ref | null | Value>[] = [...parts, ...rest];
	const n = parts.length;
	return (f) => {
		const r = collect(all, f);
		const split = (list: (Ref | null | Value)[]): SiteArgs => ({
			refs: list.slice(0, n) as (Ref | null)[],
			rest: list.slice(n) as Value[],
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
	readonly named: NamedArgs | undefined;
}

/** Arguments of a late-bound member: variables by reference, the rest as temporaries. */
export function lateArgs(
	x: Compiler,
	args: readonly Argument[],
): (f: Frame) => MaybePromise<LateArgs> {
	const positional = args.filter((a) => !a.name);
	const named = args.filter((a) => a.name);
	const parts: Part<Ref | null>[] = positional.map((a) => {
		if (!a.value) return NONE;
		if (!a.byVal && x.isVariable(a.value)) return x.ref(a.value);
		return tempOf(x, a.value, true);
	});
	const names = named.map((a) => (a.name?.name ?? '').toLowerCase());
	const values: Part<Value>[] = named.map((a) => (a.value ? x.value(a.value) : () => MISSING));
	if (named.length === 0) {
		if (parts.length === 0) return () => ({ refs: [], named: undefined });
		return (f) => {
			const r = collect(parts, f);
			return r instanceof Promise
				? r.then((refs) => ({ refs, named: undefined }))
				: { refs: r, named: undefined };
		};
	}
	const all: Part<Ref | null | Value>[] = [...parts, ...values];
	const n = parts.length;
	return (f) => {
		const r = collect(all, f);
		const split = (list: (Ref | null | Value)[]): LateArgs => ({
			refs: list.slice(0, n) as (Ref | null)[],
			named: new Map(names.map((name, i) => [name, list[n + i] as Value])),
		});
		return r instanceof Promise ? r.then(split) : split(r);
	};
}
