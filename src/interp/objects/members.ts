// Member access on run-time objects ([MS-VBAL] 5.6.12, 5.6.13.1): reads, calls, Let and Set on
// class instances (which take references, so ByRef arguments work late-bound too) and on host
// objects (which take values), and indexing into arrays.
import {
	MISSING,
	VbaRuntimeError,
	toLng,
	vObj,
	type NamedArgs,
	type Ref,
	type Value,
	type VbaObject,
	type VbaSession,
	type VObj,
} from '../../runtime/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import { scalarOf } from '../ops';
import type { RunContext } from '../run-context';
import { ClassInstance, type Access } from './class-instance';
import { InterfaceView } from './interface-view';
import { escape } from './lifetime';
import { isCountingStore, letMember } from '../../runtime/index';
import { ElementRef } from '../storage';

/** The object a value holds: error 91 for Nothing, 424 for a value that is not an object. */
export function objectOf(v: Value): VbaObject {
	if (v.vt !== 9) throw new VbaRuntimeError(424);
	if (v.v === null) throw new VbaRuntimeError(91);
	return v.v;
}

/** Argument values for a host member: objects escape, unless the host counts its references. */
const values = (args: readonly (Ref | null)[], counting: boolean): Value[] =>
	args.map((a) => {
		if (!a) return MISSING;
		const v = a.get();
		if (!counting) escape(v);
		return v;
	});

/** Calls a member of an object with argument references (`value` for Let and Set). */
export function member(
	o: VbaObject,
	name: string,
	access: Access,
	args: readonly (Ref | null)[],
	named: NamedArgs | undefined,
	run: RunContext,
	value?: Value,
): MaybeValue {
	if (o instanceof ClassInstance) return o.dispatch(name, access, args, named, value, run);
	if (o instanceof InterfaceView)
		return o.instance.dispatch(o.member(name), access, args, named, value, run, true);
	if (name.toLowerCase() === '_newenum' && o.enumerate && args.length === 0)
		return vObj(enumerator(o));
	const list = values(args, isCountingStore(o));
	switch (access) {
		case 'get':
			return o.get(name, list, named);
		case 'call':
			return o.call(name, list, named);
		case 'let':
			// A read-only member's result takes the value through its default member (`ActiveCell = 5`).
			return done(
				letMember(o, name, list, value as Value, (t, v) =>
					andThen(member(t, '', 'let', [], undefined, run, v), () => undefined),
				),
			);
		case 'set':
			// A store that counts its references (a Dictionary) holds the object counted.
			if (!isCountingStore(o)) escape(value as Value);
			return done(o.set(name, list, value as VObj));
	}
}

const EMPTY_RESULT: Value = { vt: 0 };
const done = (r: MaybePromise<void>): MaybeValue => andThen(r, () => EMPTY_RESULT);

/** `obj.[_NewEnum]`: an object that enumerates what `obj` enumerates. */
function enumerator(o: VbaObject): VbaObject {
	return {
		typeName: () => 'IEnumVARIANT',
		get: () => {
			throw new VbaRuntimeError(438);
		},
		let: () => {
			throw new VbaRuntimeError(438);
		},
		set: () => {
			throw new VbaRuntimeError(438);
		},
		call: () => {
			throw new VbaRuntimeError(438);
		},
		enumerate: () => (o.enumerate as NonNullable<VbaObject['enumerate']>)(),
	};
}

/** An array index: each index Let-coerced to Long (error 9 out of range, 13 for a non-number). */
export function indexOf(v: Value, s: VbaSession): number {
	if (v.vt === 2 || v.vt === 3) return v.v;
	return toLng(v, s);
}

/**
 * `value(args)`: an array element, else the default member called with the arguments. With
 * `access` let or set, stores `newValue` there instead.
 */
export function indexValue(
	value: Value,
	args: readonly Value[],
	refs: readonly (Ref | null)[],
	f: { readonly session: VbaSession; readonly run: RunContext },
	access: Access = 'get',
	newValue?: Value,
): MaybeValue {
	if (value.vt === 8192) {
		const idx: number[] = [];
		for (let i = 0; i < args.length; i++) {
			const s = scalarOf(args[i] as Value);
			if (s instanceof Promise)
				return s.then(() => indexValue(value, args, refs, f, access, newValue));
			idx.push(indexOf(s, f.session));
		}
		if (access === 'let' || access === 'set') {
			new ElementRef(value.v, idx).set(newValue as Value);
			return EMPTY_RESULT;
		}
		return value.v.get(idx);
	}
	if (value.vt === 9) return member(objectOf(value), '', access, refs, undefined, f.run, newValue);
	throw new VbaRuntimeError(13);
}
