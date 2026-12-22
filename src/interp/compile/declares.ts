// Calls of `Declare`d procedures. No DLL is ever loaded: the host may give a function of its own
// for one (`VbaPlatform.declares`), called with the arguments as the declaration types them; any
// other raises error 445.
import type { Argument } from '../../lang/index';
import {
	VbaRuntimeError,
	letAs,
	notSupported,
	type Ref,
	type Value,
	type VbaDeclare,
} from '../../runtime/index';
import type { DeclareParam, DeclareSymbol, StaticType } from '../../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { scalarOf } from '../ops';
import { TempCell } from '../storage';
import { lateArgs, type LateArgs } from './args';
import { checkedResult } from './declare-result';
import type { Compiler, Eval } from './types';

const EMPTY: Value = { vt: 0 };

/** The host's function for a declaration: `kernel32!GetTickCount`, `.dll` and case ignored. */
export function declareKey(lib: string, entry: string): string {
	const file = lib.split(/[\\/]/).at(-1) ?? lib;
	return `${file.replace(/\.dll$/i, '')}!${entry}`.toLowerCase();
}

export function findDeclare(
	table: Readonly<Record<string, VbaDeclare>> | undefined,
	lib: string,
	entry: string,
): VbaDeclare | undefined {
	const key = declareKey(lib, entry);
	for (const [name, f] of Object.entries(table ?? {})) {
		const at = name.lastIndexOf('!');
		if (at > 0 && declareKey(name.slice(0, at), name.slice(at + 1)) === key) return f;
	}
	return undefined;
}

export function declareCall(x: Compiler, symbol: DeclareSymbol, args: readonly Argument[]): Eval {
	const { lib, alias, procedureKind } = symbol.declaration;
	const table = x.ctx.services.session.platform.declares;
	const host = findDeclare(table, lib, alias ?? symbol.name);
	if (!host) return () => notSupported(`Calling the DLL procedure ${symbol.name} (Declare)`);
	const evaluate = lateArgs(x, args);
	return (f) =>
		andThen(evaluate(f, true), (given) =>
			andThen(place(symbol.params, given, f), (refs) =>
				andThen(f.run.answer(host(refs, f.session)), (r): MaybeValue => {
					if (procedureKind === 'Sub') return EMPTY;
					const v = r ?? EMPTY;
					return symbol.returns ? convert(symbol.returns, checkedResult(v), f) : checkedResult(v);
				}),
			),
		);
}

/** The references the host gets: one per parameter, then those of a ParamArray. */
function place(params: readonly DeclareParam[], given: LateArgs, f: Frame): MaybePromise<Ref[]> {
	const rest = params.at(-1)?.paramArray === true;
	const fixed = rest ? params.length - 1 : params.length;
	if (given.refs.length > fixed && !rest) throw new VbaRuntimeError(450);
	const list: (Ref | null)[] = [...given.refs];
	while (list.length < fixed) list.push(null);
	for (const [name, ref] of given.named ?? []) {
		const i = params.findIndex((p) => p.name.toLowerCase() === name);
		if (i < 0 || i >= fixed || list[i]) throw new VbaRuntimeError(448);
		list[i] = ref;
	}
	const out: Ref[] = [];
	const next = (i: number): MaybePromise<Ref[]> => {
		for (; i < list.length; i++) {
			const p = i < fixed ? params[i] : undefined;
			const ref = list[i];
			if (!ref) {
				if (!p?.optional) throw new VbaRuntimeError(449);
				out.push(new TempCell(EMPTY));
				continue;
			}
			const r = p ? passed(p, ref, f) : ref;
			if (r instanceof Promise)
				return r.then((done) => {
					out.push(done);
					return next(i + 1);
				});
			out.push(r);
		}
		return out;
	};
	return next(0);
}

/**
 * A variable of the declared type goes ByRef as itself, and so does a String variable passed
 * ByVal: a DLL gets the address of its buffer and writes there. Anything else is a converted copy.
 */
function passed(p: DeclareParam, ref: Ref, f: Frame): MaybePromise<Ref> {
	const v = ref.get();
	const same = p.type.kind !== 'scalar' || p.type.vt === v.vt;
	if (same && (!p.byVal || v.vt === 8)) return ref;
	return andThen(convert(p.type, v, f), (value) => new TempCell(value));
}

function convert(type: StaticType, v: Value, f: Frame): MaybeValue {
	if (type.kind !== 'scalar') return v;
	return andThen(scalarOf(v, f.run), (s) => letAs(type.vt, s, f.session));
}
