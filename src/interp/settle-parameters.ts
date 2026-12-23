// Arguments whose object may answer later (the default member a typed parameter reads, or the
// Class_Initialize of an As New variable passed by value): read before the call, as the parameters
// themselves take what they are given synchronously.
import { letAs, vObj, type Ref, type Value } from '../runtime/index';
import type { BoundProcedure, ParamSymbol } from '../semantic/index';
import { andThen, type MaybePromise } from './async';
import { hold, letGo } from './holding';
import type { ClassInstance } from './objects/class-instance';
import { release } from './objects/lifetime';
import { mayWait } from './objects/members';
import { scalarOf } from './ops';
import type { RunContext } from './run-context';
import {
	AutoNewCell,
	ElementRef,
	FieldRef,
	ObjectCell,
	ScalarCell,
	TempCell,
	VariantCell,
	read,
} from './storage';
import { temp } from './compile/variables';

type Args = readonly (Ref | null)[];

/** A variable passed ByRef whose object's default member has been read. */
export class AnsweredCell extends VariantCell {
	constructor(
		value: Value,
		readonly variable: Ref,
	) {
		super(value);
	}
	override set(v: Value): void {
		this.variable.set(v);
	}
}

/** What an argument for a scalar parameter holds; a host's own reference is not read. */
function content(arg: Ref | null | undefined): Value | undefined {
	if (arg instanceof VariantCell) return arg.value;
	if (arg instanceof ElementRef || arg instanceof FieldRef || arg instanceof AutoNewCell)
		return arg.peek();
	return arg instanceof ObjectCell ? arg.value : undefined;
}

/**
 * Whether an argument has to be asked for `param`: the object of a scalar parameter may answer
 * later, and an As New place without an object makes one when a parameter reads it.
 */
function asks(param: ParamSymbol | undefined, arg: Ref | null | undefined): boolean {
	const scalar = param?.type.kind === 'scalar';
	if (!scalar && (param?.passing !== 'ByVal' || arg instanceof TempCell)) return false;
	const v = content(arg);
	if (v?.vt !== 9) return false;
	return v.v === null ? !(arg instanceof TempCell) : scalar && mayWait(v.v);
}

/** An argument taken before a later one runs code: what a ByVal parameter holds is fixed now. */
function taken(param: ParamSymbol | undefined, arg: Ref | null, run: RunContext): Ref | null {
	if (!param || !arg || arg instanceof AutoNewCell) return arg;
	const { type } = param;
	const byVal = param.passing === 'ByVal';
	if (type.kind !== 'scalar') return byVal && !(arg instanceof TempCell) ? temp(arg.get()) : arg;
	const v = arg.get();
	// One that does not convert, Nothing included, is the error of the call, whatever comes after it.
	const converted = letAs(type.vt, v, run.session);
	if (byVal || arg instanceof TempCell) return new TempCell(converted);
	return v.vt === 9 ? new AnsweredCell(converted, arg) : arg;
}

/** Whether an argument of a call of `p` has to be asked first: see `asks`. */
export function mustAsk(p: BoundProcedure, args: Args): boolean {
	let param = 0;
	for (let i = 0; i < args.length; i++, param++) {
		const arg = args[i];
		if (p.params[param]?.paramArray) param++;
		if (arg instanceof TempCell && arg.value.vt !== 9) continue;
		if (arg && !(arg instanceof ScalarCell) && asks(p.params[param], arg)) return true;
	}
	return false;
}

/** The parameter of each argument: a ParamArray, which a Let has before its value, has none. */
const parametersOf = (p: BoundProcedure): readonly ParamSymbol[] =>
	p.params.some((q) => q.paramArray) ? p.params.filter((q) => !q.paramArray) : p.params;

/**
 * Calls `start` with the arguments once their objects have answered. All a call was given is held
 * while one is: `start` calls `bound` when its parameters hold it instead.
 */
export function settled<T>(
	p: BoundProcedure,
	args: Args,
	rest: Args,
	instance: ClassInstance | null,
	run: RunContext,
	start: (args: Args, bound: () => void) => MaybePromise<T>,
): MaybePromise<T> {
	const params = parametersOf(p);
	const first = next(params, args, 0);
	const held: Value[] = [];
	for (const list of [args, rest]) for (const a of list) hold(a, held);
	if (instance) hold(vObj(instance), held);
	const bound = (): void => {
		for (const v of held.splice(0)) release(v);
	};
	return letGo(held, () =>
		andThen(answers(params, [...args], first, run), (given) => start(given, bound)),
	);
}

/** The first argument to ask at or after `from`, or -1. */
function next(params: readonly ParamSymbol[], args: Args, from: number): number {
	for (let i = from; i < args.length; i++) if (asks(params[i], args[i])) return i;
	return -1;
}

/** Asks argument `at` and those after it, in order, and gives the list to call with. */
function answers(
	params: readonly ParamSymbol[],
	list: (Ref | null)[],
	at: number,
	run: RunContext,
	from = 0,
): MaybePromise<Args> {
	if (at < 0) return list;
	for (let i = from; i < at; i++) list[i] = taken(params[i], list[i] as Ref | null, run);
	const arg = list[at] as Ref;
	const on = (): MaybePromise<Args> => answers(params, list, next(params, list, at + 1), run, at);
	return andThen(read(arg, run), (v) => {
		const type = params[at]?.type;
		if (v.vt !== 9 || type?.kind !== 'scalar') return on();
		if (v.v === null) letAs(type.vt, v, run.session); // error 91, before later arguments are asked
		return andThen(scalarOf(v, run), (answer) => {
			list[at] = arg instanceof TempCell ? new TempCell(answer) : new AnsweredCell(answer, arg);
			return on();
		});
	});
}
