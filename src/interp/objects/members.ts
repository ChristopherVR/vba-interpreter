// Member access on run-time objects ([MS-VBAL] 5.6.12, 5.6.13.1): reads, calls, Let and Set on
// class instances (which take references, so ByRef arguments work late-bound too) and on host
// objects (which take values), and indexing into arrays.
import {
	MISSING,
	VbaRuntimeError,
	hostLet,
	isCountingStore,
	letInto,
	letMember,
	settleMember,
	toLng,
	vObj,
	type LetPlace,
	type LetPort,
	type MemberArguments,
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
import { whileAllHeld } from '../holding';
import { ClassInstance, type Access, type NamedRefs } from './class-instance';
import { InterfaceView } from './interface-view';
import { escape, isHeld } from './lifetime';
import { elementOf, ElementRef, ScalarCell, TempCell, letPlaceOfRef, read } from '../storage';

/** The object a value holds: error 91 for Nothing, 424 for a value that is not an object. */
export function objectOf(v: Value): VbaObject {
	if (v.vt !== 9) throw new VbaRuntimeError(424);
	if (v.v === null) throw new VbaRuntimeError(91);
	return v.v;
}

/** Whether reading the object's default member may give a Promise. */
export const mayWait = (o: VbaObject): boolean =>
	o.async === true || o instanceof ClassInstance || o instanceof InterfaceView;

/** Argument values for a host member: objects escape, unless the host counts its references. */
const values = (args: readonly (Ref | null)[], counting: boolean): Value[] =>
	args.map((a) => {
		if (!a) return MISSING;
		const v = a.get();
		if (!counting && isHeld(v)) escape(v);
		return v;
	});

/** As New variables among the arguments get their objects before a host sees them. */
function made(args: readonly (Ref | null)[], run: RunContext): Promise<void> | undefined {
	for (const a of args) {
		if (!a || a instanceof TempCell || a instanceof ScalarCell) continue;
		const v = read(a, run);
		if (v instanceof Promise) return v.then(() => made(args, run));
	}
	return undefined;
}

/** Do not expose internal references to a host, even through named arguments. */
function namedValues(args: NamedRefs | undefined, counting: boolean): NamedArgs | undefined {
	if (!args) return undefined;
	const out = new Map<string, Value>();
	for (const [name, ref] of args) {
		const value = ref.get();
		if (!counting) escape(value);
		out.set(name, value);
	}
	return out;
}

const NEW_ENUM = '_newenum';

/** Calls a member of an object with argument references (`value` for Let and Set). */
export function member(
	o: VbaObject,
	name: string,
	access: Access,
	args: readonly (Ref | null)[],
	named: NamedRefs | undefined,
	run: RunContext,
	value?: Value,
	/** A variable of the object's own class is asked, not `Object` or a Variant. */
	early = false,
): MaybeValue {
	if (o instanceof ClassInstance && (access !== 'let' || !early))
		return o.dispatch(name, access, args, named, value, run, early ? 'early' : 'late');
	// A member without a Let whose result is an object takes the value through that object's
	// default member (`ActiveCell = 5`).
	if (access === 'let') {
		const own = o instanceof ClassInstance || o instanceof InterfaceView;
		const waits = own ? undefined : made(args, run);
		if (waits) return waits.then(() => member(o, name, access, args, named, run, value));
		return done(letMember(o, name, args, value as Value, letPort(run, named, o, name)));
	}
	if (o instanceof InterfaceView)
		return o.instance.dispatch(
			o.member(name),
			access,
			args,
			named,
			value,
			run,
			'private',
			o.contract(name, access),
		);
	if (
		args.length === 0 &&
		name.length === NEW_ENUM.length &&
		name.toLowerCase() === NEW_ENUM &&
		o.enumerate
	)
		return vObj(enumerator(o));
	const waits = made(args, run);
	if (waits) return waits.then(() => member(o, name, access, args, named, run, value));
	const counting = isCountingStore(o);
	const list = values(args, counting);
	switch (access) {
		case 'get':
		case 'call': {
			const given = { args: list, named: namedValues(named, counting) };
			const a = settleMember(o, name, given, mayWait, run.awaits);
			return a instanceof Promise
				? a.then((settled) => ask(o, name, access, settled, counting, run))
				: ask(o, name, access, a, counting, run);
		}
		case 'set':
			// A store that counts its references (a Dictionary) holds the object counted.
			if (!counting) escape(value as Value);
			return done(run.answer(o.set(name, list, value as VObj, namedValues(named, counting))));
	}
}

/** Reads or calls a host member; one that counts references gives values counted already. */
function ask(
	o: VbaObject,
	name: string,
	access: 'get' | 'call',
	{ args, named }: MemberArguments,
	counting: boolean,
	run: RunContext,
): MaybeValue {
	const r = access === 'get' ? o.get(name, args, named) : o.call(name, args, named);
	return counting ? r : run.answer(r, hosted);
}

/** A host may keep the array or record it answers with, so what the program stores in it too. */
function hosted(v: Value): Value {
	if (v.vt === 8192 || v.vt === 36) escape(v);
	return v;
}

const EMPTY_RESULT: Value = { vt: 0 };
const done = (r: MaybePromise<void>): MaybeValue => andThen(r, () => EMPTY_RESULT);

/**
 * Members as `letMember` reaches them: class instances take argument references (ByRef works),
 * host objects values. Named arguments go to the member assigned (`assigned` of `target`), never to
 * the default member of an object it returned.
 */
function letPort(
	run: RunContext,
	named?: NamedRefs,
	target?: VbaObject,
	assigned = '',
): LetPort<Ref | null> {
	const reachOf = (o: VbaObject) => (o === target ? 'early' : 'late');
	const nm = (o: VbaObject, name: string) =>
		o === target && name === assigned ? named : undefined;
	return {
		let(o, name, args, value) {
			if (o instanceof ClassInstance)
				return o.dispatch(name, 'let', args, nm(o, name), value, run, reachOf(o));
			if (o instanceof InterfaceView)
				return o.instance.dispatch(
					o.member(name),
					'let',
					args,
					nm(o, name),
					value,
					run,
					'private',
					o.contract(name, 'let'),
				);
			// A host keeps what it is given, unless it counts its references (a Dictionary).
			const counting = isCountingStore(o);
			return hostLet(
				o,
				name,
				values(args, counting),
				value,
				counting ? undefined : escape,
				namedValues(nm(o, name), counting),
				run.awaits,
			);
		},
		get: (o, name, args) => member(o, name, 'get', args, nm(o, name), run, undefined, o === target),
		// A late-bound Let has asked for the member's result itself.
		settled: (o) => o instanceof ClassInstance && o !== target,
		awaits: run.awaits,
	};
}

/**
 * `place = value` ([MS-VBAL] 5.4.3.8) by the runtime's rules for the kind of place (`letInto`),
 * which defaults to what the place itself says (an object variable, element or field).
 */
export function letRef(
	place: Ref,
	value: Value,
	run: RunContext,
	kind: LetPlace = letPlaceOfRef(place),
): MaybeValue {
	if (kind !== 'object' && value.vt !== 9) {
		place.set(value);
		return EMPTY_RESULT;
	}
	const store = () => done(letInto(place, kind, value, letPort(run)));
	return kind === 'object' ? andThen(read(place, run), store) : store();
}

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
		// `v()` of a Variant holding an array is the whole array.
		if (args.length === 0 && (access === 'get' || access === 'call')) return value;
		const apply = (idx: number[]) => {
			if (access === 'let') return letRef(new ElementRef(value.v, idx), newValue as Value, f.run);
			if (access === 'set') {
				new ElementRef(value.v, idx).set(newValue as Value);
				return EMPTY_RESULT;
			}
			return elementOf(value.v, idx, f.run);
		};
		// The default member of an index may drop the array, or what goes into it.
		if (!args.some((v) => v.vt === 9)) return apply(args.map((v) => indexOf(v, f.session)));
		return whileAllHeld([value, newValue], () => andThen(arrayIndices(args, f.run), apply));
	}
	if (value.vt === 9) return member(objectOf(value), '', access, refs, undefined, f.run, newValue);
	throw new VbaRuntimeError(13);
}

/** Resolve every subscript once. Restarting a list after an asynchronous
 * default member read would ask the host for that same subscript forever. */
export function arrayIndices(args: readonly Value[], run: RunContext): MaybePromise<number[]> {
	for (const v of args) if (v.vt === 9) return objectIndices(args, run);
	return args.map((v) => indexOf(v, run.session));
}

/** Each object index is held until its default member is read: the one before may drop it. */
function objectIndices(args: readonly Value[], run: RunContext): MaybePromise<number[]> {
	const { session } = run;
	const idx: number[] = [];
	const resume = (from: number): MaybePromise<number[]> => {
		for (let i = from; i < args.length; i++) {
			const s = scalarOf(args[i] as Value, run);
			if (s instanceof Promise)
				return s.then((value) => {
					idx.push(indexOf(value, session));
					return resume(i + 1);
				});
			idx.push(indexOf(s, session));
		}
		return idx;
	};
	return whileAllHeld(args, () => resume(0));
}
