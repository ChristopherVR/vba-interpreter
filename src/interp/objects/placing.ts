// Arguments on their way to a procedure of a class: placed on its parameters by position and name.
import { VbaRuntimeError, placeArguments, type Ref, type Value } from '../../runtime/index';
import type { BoundProcedure } from '../../semantic/index';
import type { MaybeValue } from '../async';
import { TempCell } from '../storage';
import type { NamedRefs } from './class-instance';

/** Places positional and named arguments (and a Let/Set value) on a procedure's parameters. */
export function place(
	proc: BoundProcedure,
	args: readonly (Ref | null)[],
	named: NamedRefs | undefined,
	value: Value | undefined,
): { args: (Ref | null)[]; rest: (Ref | null)[] } {
	// A ParamArray, last but for the value of a Let or Set, takes what is left in `rest`.
	const params = proc.params.filter((p) => !p.paramArray);
	const fixed = params.length;
	const valueSlot = value === undefined ? -1 : fixed - 1;
	const limit = valueSlot >= 0 ? valueSlot : fixed;
	if (args.length > limit && fixed === proc.params.length) throw new VbaRuntimeError(450);
	let out = args.slice(0, limit);
	if (named) {
		const formals = params.slice(0, limit);
		out = placeArguments(
			out,
			named,
			formals.map((p) => p.name),
			null,
			formals.filter((p) => !p.optional).length,
		);
	}
	while (out.length < limit) out.push(null);
	const rest = args.slice(limit);
	if (valueSlot >= 0) out[valueSlot] = new TempCell(value as Value);
	return { args: out, rest };
}

/** Runs `work`, then `end` however it ends. */
export function settle(work: () => MaybeValue, end: () => void): MaybeValue {
	let r: MaybeValue;
	try {
		r = work();
	} catch (e) {
		end();
		throw e;
	}
	if (r instanceof Promise) return r.finally(end);
	end();
	return r;
}
