// Calls and indexes ([MS-VBAL] 5.6.13, 5.4.2.2): compiles each `Invocation` kind the binder chose:
// a procedure of the project, a library function, an array element, a member of a run-time
// object, or the default member / element decided at run time.
import type { Argument, Expression, Statement } from '../../lang/index';
import { VbaRuntimeError, lenOfType, letAs, type Ref, type Value } from '../../runtime/index';
import { declareCall } from './declares';
import { andThen, type MaybeValue } from '../async';
import type { Binding, Invocation, PropertyGroup, CallSite } from '../../semantic/index';
import type { Frame } from '../frame';
import { ClassInstance, classInstanceOf } from '../objects/class-instance';
import { InterfaceView } from '../objects/interface-view';
import { indexOf, indexValue, member, objectOf } from '../objects/members';
import { scalarOf } from '../ops';
import { TempCell } from '../storage';
import { addressCall } from './addresses';
import { collect, lateArgs, libraryArgs, memberArguments, siteArgs, type Part } from './args';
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
			if (!inv.indexResult) return procedureCall(x, target, inv.group, inv.site, access, value);
			const base = procedureCall(x, target, inv.group, inv.site, 'get', undefined);
			return indexed(x, base, args, access, value);
		}
		case 'declare':
			return declareCall(x, inv.symbol, args);
		case 'library': {
			if (inv.typedLength !== undefined) {
				const size = lenOfType(inv.typedLength);
				return () => size;
			}
			const address = addressCall(x, inv.entry, inv.site);
			if (address) return address;
			const call = x.ctx.services.library.compile(
				inv.entry,
				x.ctx.module,
				inv.typedArgument ?? false,
				inv.arrayBase,
			);
			const values = libraryArgs(x, inv.site);
			return (f) => {
				const a = values(f);
				if (a instanceof Promise) return a.then((r) => call(r.args, r.rest, f));
				return call(a.args, a.rest, f);
			};
		}
		case 'index':
			return indexCall(x, target, args, access, value);
		case 'dynamic':
			return dynamicCall(x, target, args, access, value);
		case 'member':
			return memberCall(x, target, args, inv.name, access, value);
		default:
			return fail(51, 'Internal error: an unbound call');
	}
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
			return andThen(value(f), (rhs) => andThen(argsOf(f), (r) => withArgs(r, rhs)));
		};
		const instance = me(f);
		return instance instanceof Promise ? instance.then(call) : call(instance);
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

/** Values of index arguments, Let-coerced to Long when used on an array. */
function indexParts(x: Compiler, args: readonly Argument[]): Part<Value>[] {
	return args.map((a) => {
		if (!a.value) return fail(449);
		return x.value(a.value);
	});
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
	if (parts.length === 1 && !value && access !== 'let' && access !== 'set') {
		const only = parts[0] as Part<Value>;
		return (f) => {
			const a = base(f);
			// The index is evaluated only once the base has settled: never two host calls at once,
			// and a failing index never leaves the base's Promise unhandled.
			if (a instanceof Promise)
				return a.then((av) => andThen(only(f), (iv) => indexValue(av, [iv], [], f)));
			const i = only(f);
			if (i instanceof Promise) return i.then((iv) => indexValue(a, [iv], [], f));
			if (a.vt === 8192 && (i.vt === 2 || i.vt === 3)) return a.v.get([i.v]);
			if (a.vt === 8192) {
				const s = scalarOf(i);
				return andThen(s, (resolved) => a.v.get([indexOf(resolved, f.session)]));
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
			andThen(value(f), (rhs) => andThen(scalarOf(rhs), (v) => letAs(vt, v, f.session)));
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
function indexed(
	x: Compiler,
	base: Eval,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
	rhsFirst = false,
	basic = false,
): Eval {
	const parts = indexParts(x, args);
	const named = args.some((a) => a.name) ? lateArgs(x, args) : undefined;
	if (rhsFirst && value)
		return (f) => {
			const r = value(f);
			const store = (rv: Value): ReturnType<Eval> => {
				const a = base(f);
				const on = (av: Value): ReturnType<Eval> => {
					const list = collect(parts, f);
					const put = (vals: Value[]) => indexValue(av, vals, [], f, access, rv);
					return list instanceof Promise ? list.then(put) : put(list);
				};
				return a instanceof Promise ? a.then(on) : on(a);
			};
			return r instanceof Promise ? r.then(store) : store(r);
		};
	return (f) => {
		const a = base(f);
		const go = (av: Value): ReturnType<Eval> => {
			// Only an object's default member has names to place the arguments by.
			if (named && av.vt === 9) return namedDefault(av, named, access, value, f);
			const list = collect(parts, f);
			const withArgs = (vals: Value[]) => {
				const refs = av.vt === 9 ? vals.map((v) => new TempCell(v)) : [];
				if (!value) return indexValue(av, vals, refs, f, access === 'call' ? 'get' : access);
				const rhs = value(f);
				const put = (r: Value) => {
					// A Variant can hold either an array or an object with a default
					// property. Only array storage gets implicit object assignment.
					if (basic && av.vt === 8192) {
						if (av.v.elemVt === 9 && r.vt !== 9) throw new VbaRuntimeError(424);
						if (av.v.elemVt === 9 || av.v.elemVt === 12)
							return indexValue(av, vals, refs, f, 'set', r);
					}
					return indexValue(av, vals, refs, f, access, r);
				};
				return rhs instanceof Promise ? rhs.then(put) : put(rhs);
			};
			return list instanceof Promise ? list.then(withArgs) : withArgs(list);
		};
		return a instanceof Promise ? a.then(go) : go(a);
	};
}

/** `v(key:=k)`: the default member of the object `v` holds, its arguments placed by name. */
function namedDefault(
	v: Value,
	argsOf: ReturnType<typeof lateArgs>,
	access: Access,
	value: Eval | undefined,
	f: Frame,
): ReturnType<Eval> {
	const o = objectOf(v);
	const how = !value && access === 'call' ? 'get' : access;
	const a = argsOf(f, o instanceof ClassInstance || o instanceof InterfaceView);
	return andThen(a, (r) =>
		value
			? andThen(value(f), (rhs) => member(o, '', how, r.refs, r.named, f.run, rhs))
			: member(o, '', how, r.refs, r.named, f.run),
	);
}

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
	const rhsOf = value ?? (() => undefined as unknown as Value);
	if (target.kind === 'Name' && b?.kind === 'dynamic') {
		const n = x.dynamics.of(b.name, b.document, b.fallback);
		return (f) => {
			const a = argsOf(f);
			const go = (r: Awaited<typeof a>) => {
				const rhs = value ? rhsOf(f) : undefined;
				if (rhs instanceof Promise)
					return rhs.then((v) => x.dynamics.access(n, f, access, r.refs, r.named, v));
				return x.dynamics.access(n, f, access, r.refs, r.named, rhs);
			};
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
			const call = (r: Awaited<typeof a>) => {
				const rhs = value ? rhsOf(f) : undefined;
				if (rhs instanceof Promise)
					return rhs.then((v) => member(obj, name, access, r.refs, r.named, f.run, v));
				return member(obj, name, access, r.refs, r.named, f.run, rhs);
			};
			return a instanceof Promise ? a.then(call) : call(a);
		};
		return o instanceof Promise ? o.then(go) : go(o);
	};
}

/** The instance an early-bound member is called on: error 91 for Nothing, 13 for another object. */
function instanceOf(v: Value): ClassInstance {
	if (v.vt !== 9 || v.v === null) throw new VbaRuntimeError(91);
	const o = classInstanceOf(v);
	if (!o) throw new VbaRuntimeError(13);
	return o;
}
