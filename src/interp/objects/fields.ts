// A class's public variables as members, and what a member's result does with arguments it was
// given (`o.Items(1)`, `o.Items(1) = x`). Office tells the two bindings apart (conformance cases
// late_members and early_fields): through `Object` or a Variant only an object's default member
// takes arguments, all else being error 451; a variable of the class indexes the array in the
// field, and a store goes to an element of a copy.
import {
	MISSING,
	VbaRuntimeError,
	letDefault,
	letInto,
	letValue,
	type LetPort,
	type Ref,
	type Value,
} from '../../runtime/index';
import { andThen, type MaybeValue } from '../async';
import type { RunContext } from '../run-context';
import { letPlaceOfRef, read } from '../storage';
import type { Access } from './class-instance';
import { isCollection, storeItem } from './collection-store';
import { lateScalar } from './late-arguments';
import { arrayIndices, indexValue, member } from './members';

type Args = readonly (Ref | null)[];
const EMPTY: Value = { vt: 0 };

const valuesOf = (args: Args): Value[] => args.map((a) => a?.get() ?? MISSING);

/** The object that takes a late-bound member's surplus arguments: 451 for a value, 438 for Nothing. */
function lateObject(v: Value): NonNullable<Extract<Value, { vt: 9 }>['v']> {
	if (v.vt !== 9) throw new VbaRuntimeError(451);
	if (v.v === null) throw new VbaRuntimeError(438);
	return v.v;
}

/** `o.Member(args)` where the member takes none: its result is indexed. */
function applyArgs(v: Value, args: Args, run: RunContext, early: boolean): MaybeValue {
	if (early) return indexValue(v, valuesOf(args), args, { session: run.session, run });
	return member(lateObject(v), '', 'get', args, undefined, run);
}

/** `o.Member(args) = value` (or Set), where the member itself takes neither. */
function storeWithArgs(
	v: Value,
	access: Access,
	args: Args,
	value: Value,
	run: RunContext,
	early: boolean,
): MaybeValue {
	if (!early) {
		const o = lateObject(v);
		if (isCollection(o) && (access === 'let' || access === 'set'))
			return storeItem(o, access, args, value, run, 'object');
		return member(o, '', access, args, undefined, run, value);
	}
	if (access === 'set' && value.vt !== 9)
		throw new VbaRuntimeError(v.vt === 9 && v.v === null ? 91 : 424);
	if (v.vt !== 8192)
		return indexValue(v, valuesOf(args), args, { session: run.session, run }, access, value);
	return andThen(arrayIndices(valuesOf(args), run), (at) => {
		v.v.offset(at);
		return EMPTY;
	});
}

/** Reads, assigns or indexes the public variable `ref` of an object. */
function fieldAccess(
	ref: Ref,
	access: Access,
	args: Args,
	value: Value,
	run: RunContext,
	early: boolean,
): MaybeValue {
	if (access === 'get' || access === 'call') {
		// `o.Field` as a statement calls a method, which a variable is not.
		if (access === 'call' && !early) throw new VbaRuntimeError(438);
		const v = read(ref, run);
		return args.length === 0 ? v : andThen(v, (x) => applyArgs(x, args, run, early));
	}
	if (args.length > 0)
		return andThen(read(ref, run), (v) => storeWithArgs(v, access, args, value, run, early));
	if (access === 'let') return letField(ref, value, run, early);
	if (!early && letPlaceOfRef(ref) === 'typed') throw new VbaRuntimeError(451);
	ref.set(value);
	return EMPTY;
}

/**
 * `obj.Field = value`: a field takes the value as a variable would, except that an object field
 * passes the value's default member read once on to its own object's default member (Office calls
 * the field's Let with that value).
 */
function letField(ref: Ref, value: Value, run: RunContext, early: boolean): MaybeValue {
	const kind = letPlaceOfRef(ref);
	if (kind === 'typed' && !early) {
		const { vt } = ref.get();
		return andThen(lateScalar(vt, value, run), (v) => {
			ref.set(v);
			return EMPTY;
		});
	}
	if (kind !== 'object') return andThen(run.answer(letInto(ref, kind, value)), () => EMPTY);
	const port: LetPort<Value> = {
		let: (o, name, args, v) => run.answer(o.let(name, args, v)),
		get: (o, name, args) => run.answer(o.get(name, args)),
	};
	return andThen(run.answer(letValue(value)), (v) =>
		andThen(letDefault(ref.get(), v, port), () => EMPTY),
	);
}

/** What a class instance asks of this module, which itself calls the members of objects. */
export const fields = { applyArgs, storeWithArgs, fieldAccess };
export type Fields = typeof fields;
