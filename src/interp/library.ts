// Calls into VBA's standard library: each catalogue entry (semantic/library) names the runtime
// export that implements it and its calling convention; this table turns that into one closure
// per entry and module. The `special` entries need the frame or the module and live here.
import * as runtime from '../runtime/index';
import {
	VbaRuntimeError,
	arrayOf,
	given,
	scalar,
	toLng,
	vArr,
	vLng,
	type Value,
	type VbaSession,
} from '../runtime/index';
import type { BoundModule, LibraryFunction } from '../semantic/index';
import type { MaybeValue } from './async';
import type { Frame } from './frame';

export type LibraryCall = (
	args: readonly (Value | undefined)[],
	rest: readonly Value[],
	f: Frame,
) => MaybeValue;

type RuntimeFn = (...args: unknown[]) => runtime.MaybePromise<Value> | void;

const exports = runtime as unknown as Record<string, unknown>;

const optional = (v: Value | undefined): Value | undefined => (v && given(v) ? v : undefined);

/** `LBound`/`UBound`: the bound of dimension `dim` (1 by default) of an array value. */
function bound(
	which: 'lbound' | 'ubound',
	args: readonly (Value | undefined)[],
	s: VbaSession,
): Value {
	const a = args[0];
	if (!a || a.vt !== 8192) throw new VbaRuntimeError(13);
	const d = optional(args[1]);
	const dim = d ? toLng(scalar(d), s) : 1;
	return vLng(which === 'lbound' ? a.v.lbound(dim) : a.v.ubound(dim));
}

function special(entry: LibraryFunction, arrayBase: 0 | 1): LibraryCall {
	switch (entry.name.toLowerCase()) {
		case 'load':
		case 'unload':
			return (args, _rest, f) => {
				if (!args[0]) throw new VbaRuntimeError(449);
				return f.run.services.forms.statement(entry.name === 'Unload', args[0], f.run);
			};
		case 'dimarray':
			return (_args, rest, f) => runtime.basicDimArray(rest, f.session, arrayBase);
		case 'array':
			return (_args, rest, f) => vArr(arrayOf(rest, arrayBase, f.session));
		case 'lbound':
			return (args, _rest, f) => bound('lbound', args, f.session);
		case 'ubound':
			return (args, _rest, f) => bound('ubound', args, f.session);
		case 'erl':
			return (_args, _rest, f) => vLng(f.erl);
		case 'error':
		case 'error$': {
			const text = entry.name.endsWith('$');
			return (args, _rest, f) => {
				const n = optional(args[0]) ?? vLng(f.session.err.number);
				const v = runtime.error(n, f.session);
				return text && v.vt !== 8 ? vStrOf(v, f.session) : v;
			};
		}
		default:
			return () => {
				throw new VbaRuntimeError(445, `${entry.name} is not supported in this environment`);
			};
	}
}

const vStrOf = (v: Value, s: VbaSession): Value => runtime.vStr(runtime.toStr(scalar(v), s));

export class LibraryDispatch {
	private readonly cache = new Map<string, LibraryCall>();
	/** `typed`: a conversion whose argument has a static type (the invocation's `typedArgument`). */
	compile(
		entry: LibraryFunction,
		module: BoundModule,
		typed = false,
		arrayBase = module.options.base,
	): LibraryCall {
		// Plain Basic RGB and VBA.RGB can occur in the same module.
		const key = `${module.name}\u0000${entry.runtime}\u0000${entry.name}\u0000${typed}\u0000${arrayBase}`;
		let call = this.cache.get(key);
		if (!call) {
			call = this.build(entry, module, typed, arrayBase);
			this.cache.set(key, call);
		}
		return call;
	}

	/** The Let of an assignable library name (`Date = d`, `Calendar = vbCalGreg`). */
	setter(entry: LibraryFunction): ((session: VbaSession, value: Value) => Value) | undefined {
		const fn = entry.setter ? exports[entry.setter] : undefined;
		return typeof fn === 'function' ? (fn as (s: VbaSession, v: Value) => Value) : undefined;
	}

	private build(
		entry: LibraryFunction,
		module: BoundModule,
		typed: boolean,
		arrayBase: 0 | 1,
	): LibraryCall {
		if (entry.convention === 'special') return special(entry, arrayBase);
		const fn = entry.runtime ? exports[entry.runtime] : undefined;
		if (typeof fn !== 'function')
			return () => {
				throw new VbaRuntimeError(445, `${entry.name} is not supported in this environment`);
			};
		const f = fn as RuntimeFn;
		const n = entry.paramArray ? entry.params.length - 1 : entry.params.length;
		const pad = (args: readonly (Value | undefined)[]): readonly (Value | undefined)[] => {
			if (args.length === n) return args;
			const out = args.slice(0, n);
			while (out.length < n) out.push(undefined);
			return out;
		};
		const result = (r: runtime.MaybePromise<Value> | void): MaybeValue => r ?? runtime.EMPTY;
		const compareText: runtime.CompareMode = module.options.compareText ? 1 : 0;
		switch (entry.convention) {
			case 'env':
				return (args, _rest, fr) => result(f(...pad(args), fr.session));
			case 'conversion':
				return (args, _rest, fr) => result(f(args[0], fr.session, typed));
			case 'compare':
				return (args, _rest, fr) => result(f(...pad(args), compareText, fr.session));
			case 'session':
				return (args, _rest, fr) => result(f(fr.session, ...pad(args)));
			case 'pure':
				return (args) => result(f(...pad(args)));
			case 'list':
				return (args, rest, fr) => result(f(...pad(args), rest, fr.session));
		}
	}
}
