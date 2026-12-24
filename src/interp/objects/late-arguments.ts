// The arguments of a late-bound call of a class's member, as Office passes them (conformance cases
// late_byref_types and late_values): a typed ByRef parameter takes a variable only when it is
// declared with that very type, so never a Variant one, whatever it holds. A literal, an expression
// or a ByVal argument is converted, and whatever has no value to convert (Nothing, Null, an object
// without a default member) is error 13 where an early-bound call has 91, 94 or 438.
import { VbaRuntimeError, letAs, type Ref, type Value } from '../../runtime/index';
import { isTrappable } from '../../exec/outcome';
import type { BoundProcedure, ParamSymbol, StaticType } from '../../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import { whileAllHeld } from '../holding';
import { scalarOf } from '../ops';
import type { RunContext } from '../run-context';
import {
	ElementRef,
	LazyArray,
	ObjectCell,
	ScalarCell,
	TempCell,
	UdtCell,
	holdsType,
} from '../storage';

type Args = readonly (Ref | null)[];

const mismatch = (): never => {
	throw new VbaRuntimeError(13);
};

/** `v` as a late-bound call converts it to `vt`: overflow stays error 6. */
export function lateScalar(vt: number, v: Value, run: RunContext): MaybeValue {
	const convert = (x: Value): Value => {
		try {
			return letAs(vt, x, run.session);
		} catch (e) {
			if (e instanceof VbaRuntimeError && e.number === 94) return mismatch();
			throw e;
		}
	};
	if (v.vt !== 9) return convert(v);
	if (v.v === null) return mismatch();
	const failed = (e: unknown): never => {
		if (!isTrappable(e)) throw e;
		return mismatch();
	};
	let read: MaybeValue;
	try {
		read = scalarOf(v, run);
	} catch (e) {
		return failed(e);
	}
	return read instanceof Promise ? read.then(convert, failed) : convert(read);
}

/** The caller's variable that an element of a ParamArray stands for, or the argument itself. */
function variableOf(arg: Ref): Ref {
	let at = arg;
	while (at instanceof ElementRef && at.array instanceof LazyArray) {
		const next = at.array.standsFor(at.at);
		if (!next) break;
		at = next;
	}
	return at;
}

/** Whether a variable can be the ByRef parameter: only one declared with its type. */
function fits(type: StaticType, arg: Ref): boolean {
	if (type.kind === 'scalar') return holdsType(arg, type.vt);
	if (type.kind === 'object') return holdsType(arg, 9);
	if (type.kind !== 'array') return true;
	return !(arg instanceof ScalarCell || arg instanceof ObjectCell || arg instanceof UdtCell);
}

function given(param: ParamSymbol, arg: Ref, run: RunContext): MaybePromise<Ref> {
	const { type } = param;
	if (type.kind === 'variant') return arg;
	if (param.passing !== 'ByVal' && !(arg instanceof TempCell))
		return fits(type, arg) ? arg : mismatch();
	const v = arg.get();
	if (type.kind === 'object') return v.vt === 9 ? arg : mismatch();
	if (type.kind !== 'scalar' || v.vt === type.vt) return arg;
	return andThen(lateScalar(type.vt, v, run), (x) => new TempCell(x));
}

/** An argument that is a scalar of the parameter's own type already. */
const fitting = (param: ParamSymbol | undefined, arg: Ref): boolean =>
	param?.type.kind === 'scalar' &&
	(arg instanceof TempCell || arg instanceof ScalarCell) &&
	arg.value.vt === param.type.vt;

/** The parameters of a procedure that convert their arguments; null when all are Variants. */
const typed = new WeakMap<BoundProcedure, readonly ParamSymbol[] | null>();

/** The arguments (and the value of a Let) as `proc` takes them from a late-bound call. */
export function lateArguments(
	proc: BoundProcedure,
	args: Args,
	run: RunContext,
): MaybePromise<Args> {
	let params = typed.get(proc);
	if (params === undefined) {
		const all = proc.params.filter((p) => !p.paramArray);
		params = all.every((p) => p.type.kind === 'variant') ? null : all;
		typed.set(proc, params);
	}
	if (params === null) return args;
	if (args.every((a, i) => !a || fitting(params[i], a))) return args;
	const formals = params;
	const out = args.map((a) => (a ? variableOf(a) : a));
	const from = (start: number): MaybePromise<Args> => {
		for (let i = start; i < out.length; i++) {
			const arg = out[i];
			const param = formals[i];
			if (!arg || !param) continue;
			const r = given(param, arg, run);
			if (r instanceof Promise)
				return r.then((x) => {
					out[i] = x;
					return from(i + 1);
				});
			out[i] = r;
		}
		return out;
	};
	// A default member that is read may drop another argument.
	return whileAllHeld(out, () => from(0));
}
