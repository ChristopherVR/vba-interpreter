// Calls and indexes ([MS-VBAL] 5.6.13, 5.4.2.2): compiles each `Invocation` kind the binder chose:
// a procedure of the project, a library function, an array element, a member of a run-time
// object, or the default member / element decided at run time.
import type { Argument, Expression, Statement } from '../../lang/index';
import { EMPTY, VbaRuntimeError, letAs, type Ref, type Value } from '../../runtime/index';
import { declareCall } from './declares';
import { andThen, type MaybeValue } from '../async';
import type { Binding, Invocation, PropertyGroup, CallSite } from '../../semantic/index';
import type { Frame } from '../frame';
import { ClassInstance, classInstanceOf } from '../objects/class-instance';
import { InterfaceView } from '../objects/interface-view';
import { indexOf, indexValue, member, objectOf } from '../objects/members';
import { scalarOf } from '../ops';
import { TempCell, elementOf } from '../storage';
import { kept, whileAllHeld, whileHeld } from '../holding';
import { libraryCall } from './library-call';
import { allRefs, lateArgs, memberArguments, siteArgs, type LateArgs } from './args';
import type { Part } from './collect';
import { callsCode, mayDrop } from './held';
import { indexParts, indexed } from './indexing';
import { fail, type Access, type Compiler, type Eval } from './types';

/**
 * Compiles a call or index. `value` (for Let and Set) is the right-hand side, appended as the
 * last argument of a Property Let/Set or stored into the element or default member.
 */
export function invocationValue(
	x: Compiler,
	node: Expression | Statement,
	target: Expression,
	args: readonly Argument[],
	access: Access,
	value?: Eval,
): Eval {
	const inv: Invocation | undefined = x.ctx.invocation(node);
	switch (inv?.kind) {
		case 'call': {
			if (inv.throughResult && value) {
				const result = procedureCall(x, target, inv.group, inv.site, 'get', undefined);
				const property = inv.group.method === null;
				if (!mayDrop(x.ctx, [], value))
					return (f) => andThen(result(f), (r) => letThrough(r, value, f, property));
				return (f) =>
					andThen(result(f), (r) => whileHeld(r, () => letThrough(r, value, f, property)));
			}
			if (!inv.indexResult) return procedureCall(x, target, inv.group, inv.site, access, value);
			const base = procedureCall(x, target, inv.group, inv.site, 'get', undefined);
			return indexed(x, base, args, access, value);
		}
		case 'declare':
			return declareCall(x, inv.symbol, args);
		case 'library':
			return libraryCall(x, inv);
		case 'index':
			return indexCall(x, target, args, access, value);
		case 'dynamic':
			if (inv.whole) return x.value(target);
			return dynamicCall(x, target, args, access, value);
		case 'member':
			return memberCall(x, target, args, inv.name, access, value);
		default:
			return fail(51, 'Internal error: an unbound call');
	}
}

/**
 * Lets the default member of a returned object. For any other value of a Variant, "the assignment
 * has no effect" when a function returned it (Microsoft's page on a function call on the left side
 * of an assignment), and error 451 is raised when a Property Get without a Property Let did.
 */
function letThrough(r: Value, value: Eval, f: Frame, property: boolean): MaybeValue {
	return andThen(value(f), (rhs) => {
		if (r.vt === 9) return member(objectOf(r), '', 'let', [], undefined, f.run, rhs);
		if (property) throw new VbaRuntimeError(451);
		return EMPTY;
	});
}

export function procedureCall(
	x: Compiler,
	target: Expression,
	group: PropertyGroup,
	site: CallSite,
	access: Access,
	value: Eval | undefined,
): Eval {
	const proc = group.forAccess(access);
	if (!proc) return fail(access === 'get' ? 451 : 438);
	const services = x.ctx.services;
	const argsOf = siteArgs(x, site, proc.params);
	const me = receiverOf(x, target);
	const given = [...site.params.map((a) => a?.expression), ...site.rest];
	const argsDrop = mayDrop(x.ctx, given, undefined);
	const drops = argsDrop || mayDrop(x.ctx, [], value);
	// The object of an early-bound member is evaluated first, then the right-hand side, then the
	// arguments.
	return (f) => {
		const call = (instance: ClassInstance | null): MaybeValue => {
			const withArgs = (r: Args, rhs?: Value) =>
				services.invoke(
					proc,
					rhs ? [...r.refs, new TempCell(rhs)] : r.refs,
					r.rest,
					instance,
					f.run,
				);
			if (!value) return andThen(argsOf(f), (r) => withArgs(r));
			return andThen(value(f), (rhs) => {
				const rest = () => andThen(argsOf(f), (r) => withArgs(r, rhs));
				return argsDrop ? whileHeld(rhs, rest) : rest();
			});
		};
		const instance = me(f);
		if (!drops) return instance instanceof Promise ? instance.then(call) : call(instance);
		const held = (o: ClassInstance | null): MaybeValue =>
			o ? whileHeld({ vt: 9, v: o }, () => call(o)) : call(o);
		return instance instanceof Promise ? instance.then(held) : held(instance);
	};
}

type Args = { refs: (Ref | null)[]; rest: (Ref | null)[] };

/** Where `Me` of the called procedure comes from: none, the caller's own, or the member's object. */
function receiverOf(
	x: Compiler,
	target: Expression,
): (f: Frame) => ClassInstance | null | Promise<ClassInstance | null> {
	const b: Binding | undefined = x.ctx.binding(target);
	if (b?.kind !== 'procedure' || b.receiver === 'none') return () => null;
	if (b.receiver === 'self' || target.kind !== 'MemberAccess') return (f) => f.instance;
	const object = x.qualifier(target);
	return (f) => {
		const o = object(f);
		return o instanceof Promise ? o.then(instanceOf) : instanceOf(o);
	};
}

function indexCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
): Eval {
	const base = x.value(target);
	const parts = indexParts(x, args);
	if (
		parts.length === 1 &&
		!value &&
		access !== 'let' &&
		access !== 'set' &&
		!callsCode(x.ctx, [args[0]?.value], undefined)
	) {
		const index = parts[0] as Part<Value>;
		const drops = mayDrop(x.ctx, [args[0]?.value], undefined);
		return (f) => {
			const a = base(f);
			// The index is evaluated only once the base has settled: never two host calls at once,
			// and a failing index never leaves the base's Promise unhandled.
			if (a instanceof Promise)
				return a.then((av) =>
					andThen(
						whileHeld(av, () => index(f)),
						(iv) => indexValue(av, [iv], [], f),
					),
				);
			// The array stays while a default member in the index is read.
			const i = drops ? kept(a, f, index) : index(f);
			if (i instanceof Promise) return i.then((iv) => indexValue(a, [iv], [], f));
			if (a.vt === 8192 && (i.vt === 2 || i.vt === 3)) return elementOf(a.v, [i.v], f.run);
			if (a.vt === 8192) {
				const at = (v: Value) => elementOf(a.v, [indexOf(v, f.session)], f.run);
				return i.vt === 9 ? whileHeld(a, () => andThen(scalarOf(i, f.run), at)) : at(i);
			}
			return indexValue(a, [i], [], f);
		};
	}
	// Storing into an element of a declared array evaluates the right-hand side before the
	// indexes; a Variant holding an array evaluates the indexes first (as Office does).
	const type = x.ctx.typeOf(target);
	const rhsFirst = value !== undefined && type.kind === 'array';
	if (value && access === 'let' && type.kind === 'array' && type.element.kind === 'scalar') {
		// A failed scalar conversion (including a default member read) also precedes the
		// subscripts. The eventual element store receives a value of the declared scalar type.
		const vt = type.element.vt;
		const converted: Eval = (f) =>
			andThen(value(f), (rhs) => andThen(scalarOf(rhs, f.run), (v) => letAs(vt, v, f.session)));
		return indexed(x, base, args, access, converted, true);
	}
	return indexed(x, base, args, access, value, rhsFirst);
}

export function dynamicCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
	basic = false,
): Eval {
	return indexed(x, x.value(target), args, access, value, false, basic);
}

/** Indexes a value at run time: an array element, or the default member with the arguments. */

function memberCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	name: string,
	access: Access,
	value: Eval | undefined,
): Eval {
	const b = x.ctx.binding(target);
	const argsOf = lateArgs(x, memberArguments(x, b, access, args));
	const valueDrops = mayDrop(x.ctx, [], value);
	const drops =
		valueDrops ||
		mayDrop(
			x.ctx,
			args.map((a) => a.value),
			undefined,
		);
	/** Evaluates the right-hand side, if any, then goes on with the member. */
	const withValue = (f: Frame, r: LateArgs, go: (v?: Value) => MaybeValue): MaybeValue => {
		if (!value) return go();
		const rest = () => andThen(value(f), go);
		return valueDrops ? whileAllHeld(allRefs(r), rest) : rest();
	};
	if (target.kind === 'Name' && b?.kind === 'dynamic') {
		const n = x.dynamics.of(b.name, b.document, b.fallback);
		return (f) => {
			const a = argsOf(f);
			const go = (r: LateArgs) =>
				withValue(f, r, (v) => x.dynamics.access(n, f, access, r.refs, r.named, v));
			return a instanceof Promise ? a.then(go) : go(a);
		};
	}
	if (target.kind !== 'MemberAccess' && target.kind !== 'DictionaryAccess')
		return fail(51, 'Internal error: a member call without an object');
	const object = x.qualifier(target);
	return (f) => {
		const o = object(f);
		const go = (ov: Value) => {
			const obj = objectOf(ov);
			const a = argsOf(f, obj instanceof ClassInstance || obj instanceof InterfaceView);
			const call = (r: LateArgs) => {
				if (!value) return member(obj, name, access, r.refs, r.named, f.run);
				return withValue(f, r, (v) => {
					const store = () => member(obj, name, access, r.refs, r.named, f.run, v);
					// The value's default member may drop the object and the arguments.
					if (v?.vt !== 9 || access !== 'let') return store();
					return whileHeld(ov, () => whileAllHeld(allRefs(r), store));
				});
			};
			return a instanceof Promise ? a.then(call) : call(a);
		};
		if (!drops) return o instanceof Promise ? o.then(go) : go(o);
		const held = (ov: Value) => whileHeld(ov, () => go(ov));
		return o instanceof Promise ? o.then(held) : held(o);
	};
}

/** The instance an early-bound member is called on: error 91 for Nothing, 13 for another object. */
function instanceOf(v: Value): ClassInstance {
	if (v.vt !== 9 || v.v === null) throw new VbaRuntimeError(91);
	const o = classInstanceOf(v);
	if (!o) throw new VbaRuntimeError(13);
	return o;
}
