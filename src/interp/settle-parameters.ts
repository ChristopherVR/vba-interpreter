// Arguments of typed parameters whose default member may answer later: read before the call, as the
// parameters themselves convert what they are given synchronously.
import type { Ref, Value } from '../runtime/index';
import type { BoundProcedure } from '../semantic/index';
import { andThen, type MaybePromise } from './async';
import { mayWait } from './objects/members';
import { scalarOf } from './ops';
import type { RunContext } from './run-context';
import { ElementRef, FieldRef, ObjectCell, TempCell, VariantCell, read } from './storage';

/** A variable passed ByRef whose object's default member has been read. */
class AnsweredCell extends VariantCell {
	constructor(
		value: Value,
		private readonly variable: Ref,
	) {
		super(value);
	}
	override set(v: Value): void {
		this.variable.set(v);
	}
}

/** What an argument for a parameter of a scalar type holds; a host's own reference is not read. */
function held(arg: Ref | null | undefined, run: RunContext): MaybePromise<Value> | undefined {
	if (arg instanceof VariantCell) return arg.value;
	const own = arg instanceof ObjectCell || arg instanceof ElementRef || arg instanceof FieldRef;
	return own ? read(arg, run) : undefined;
}

/** The arguments once their objects have answered; undefined when none has to be asked. */
export function settleParameters(
	p: BoundProcedure,
	args: readonly (Ref | null)[],
	run: RunContext,
): MaybePromise<(Ref | null)[]> | undefined {
	let param = 0;
	for (let i = 0; i < args.length; i++) {
		// A ParamArray, which a Property Let has before its value, has no place in `args`.
		if (p.params[param]?.paramArray) param++;
		if (p.params[param++]?.type.kind !== 'scalar') continue;
		const arg = args[i] as Ref | null;
		const object = held(arg, run);
		if (!object) continue;
		if (!(object instanceof Promise) && !(object.vt === 9 && object.v && mayWait(object.v)))
			continue;
		const answer = andThen(object, (v) => scalarOf(v, run));
		return andThen(answer, (v) =>
			args.map((a, j) => {
				if (j !== i || !arg) return a;
				return arg instanceof TempCell ? new TempCell(v) : new AnsweredCell(v, arg);
			}),
		);
	}
	return undefined;
}
