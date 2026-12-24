// Calls and indexes ([MS-VBAL] 5.6.13, 5.4.2.2): compiles each `Invocation` kind the binder chose:
// a procedure of the project, a library function, an array element, a member of a run-time
// object, or the default member / element decided at run time.
import type { Argument, Expression, Statement } from '../../lang/index';
import { EMPTY, VbaRuntimeError, letAs, type Ref, type Value } from '../../runtime/index';
import { declareCall } from './declares';
import { andThen, type MaybeValue } from '../async';
import { type Invocation, type PropertyGroup, type CallSite } from '../../semantic/index';
import type { Frame } from '../frame';
import { classInstanceOf, type ClassInstance } from '../objects/class-instance';
import { indexOf, indexValue, member, objectOf } from '../objects/members';
import { scalarOf } from '../ops';
import { LazyArray, TempCell, elementOf } from '../storage';
import { kept as whileKept, whileAllHeld, whileHeld } from '../holding';
import { kept } from './kept';
import { libraryCall } from './library-call';
import { siteArgs } from './args';
import { unlocking } from './locked';
import type { Part } from './collect';
import { isPlain } from './deferred';
import { callsCode, mayDrop, notedAs } from './held';
import { indexParts, indexed } from './indexing';
import { memberCall } from './member-call';
import { checked, withoutObject } from './receiver';
import { AFTER_ARGUMENTS, RECEIVER, rankArguments, temporaries } from './release-order';
import { fail, type Access, type Compiler, type Eval } from './types';

/**
 * Compiles a call or index. `value` (for Let and Set) is the right-hand side, appended as the
 * last argument of a Property Let/Set or stored into the element or default member.
 */
export function invocationValue(...given: Parameters<typeof invocation>): Eval {
	const value = invocation(...given);
	const kind = given[0].ctx.invocation(given[1])?.kind;
	return kind === 'call' || kind === 'member' ? kept(given[0], value) : value;
}

function invocation(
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
	const b = x.ctx.binding(target);
	const object =
		b?.kind === 'procedure' && b.receiver === 'object' && target.kind === 'MemberAccess'
			? x.qualifier(target)
			: null;
	const isSelf = b?.kind === 'procedure' && b.receiver !== 'none';
	const given = [...site.params.map((a) => a?.expression), ...site.rest];
	const argsDrop = mayDrop(x.ctx, given, undefined);
	// An element given as the value keeps its array locked while the arguments are evaluated.
	const locks = value !== undefined && callsCode(x.ctx, given, undefined);
	const drops = argsDrop || mayDrop(x.ctx, [], value);
	// The right-hand side comes before the arguments, and an object, however it is found, after both
	// when one of them calls something. Only then does a missing object raise its error.
	const evaluated = (f: Frame, go: (r: Args) => MaybeValue): MaybeValue => {
		if (locks) return unlocking((g) => evaluate(g, go))(f);
		return evaluate(f, go);
	};
	const evaluate = (f: Frame, go: (r: Args) => MaybeValue): MaybeValue => {
		if (!value) return andThen(argsOf(f), go);
		const rhs = value(f);
		return rhs instanceof Promise ? rhs.then((v) => after(f, v, go)) : after(f, rhs, go);
	};
	/** The arguments, once the right-hand side `rhs` is there. */
	const after = (f: Frame, rhs: Value, go: (r: Args) => MaybeValue): MaybeValue => {
		f.run.terminations.rank(rhs, AFTER_ARGUMENTS);
		const rest = () =>
			andThen(argsOf(f), (r) => {
				r.refs.push(new TempCell(rhs));
				return go(r);
			});
		return argsDrop ? whileHeld(rhs, rest) : rest();
	};
	if (!object) {
		const invoke = (f: Frame, r: Args): MaybeValue =>
			services.invoke(proc, r.refs, r.rest, isSelf ? f.instance : null, f.run);
		if (value) return (f) => evaluated(f, (r) => invoke(f, r));
		return (f) => {
			const r = argsOf(f);
			return r instanceof Promise ? r.then((given) => invoke(f, given)) : invoke(f, r);
		};
	}
	/** Calls the procedure on `ov`, found once everything else of the call was there. */
	const found = (f: Frame, r: Args, mark: number, ov: Value): MaybeValue => {
		f.rank(ov, RECEIVER);
		let instance: ClassInstance;
		try {
			instance = instanceOf(ov);
		} catch (e) {
			return withoutObject(proc.params, r.refs, f, e);
		}
		if (access === 'set') checked(access, r.refs.at(-1)?.get());
		if (!value) rankArguments(f, r.refs);
		const { terminations } = f.run;
		if (terminations.size > 0) terminations.precede(mark, temporaries(r.refs));
		return services.invoke(proc, r.refs, r.rest, instance, f.run);
	};
	if (callsCode(x.ctx, given, value)) {
		const find = (f: Frame, r: Args): MaybeValue => {
			const { mark } = f.run.terminations;
			const ov = object(f);
			return ov instanceof Promise ? ov.then((o) => found(f, r, mark, o)) : found(f, r, mark, ov);
		};
		return (f) => evaluated(f, (r) => whileAllHeld(r.refs, () => find(f, r), r.rest));
	}
	const call = (f: Frame, instance: ClassInstance, r: Args): MaybeValue => {
		if (access === 'set') checked(access, r.refs.at(-1)?.get());
		if (!value) rankArguments(f, r.refs);
		return services.invoke(proc, r.refs, r.rest, instance, f.run);
	};
	const on = (f: Frame, ov: Value): MaybeValue => {
		f.rank(ov, RECEIVER);
		let instance: ClassInstance;
		try {
			instance = instanceOf(ov);
		} catch (e) {
			return evaluated(f, (r) => withoutObject(proc.params, r.refs, f, e));
		}
		if (drops) return whileHeld(ov, () => evaluated(f, (r) => call(f, instance, r)));
		if (value) return evaluated(f, (r) => call(f, instance, r));
		const r = argsOf(f);
		return r instanceof Promise
			? r.then((given) => call(f, instance, given))
			: call(f, instance, r);
	};
	return (f) => {
		const o = object(f);
		return o instanceof Promise ? o.then((ov) => on(f, ov)) : on(f, o);
	};
}

type Args = { refs: (Ref | null)[]; rest: readonly (Ref | null)[] };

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
			const i = drops ? whileKept(a, f, index) : index(f);
			if (i instanceof Promise) return i.then((iv) => indexValue(a, [iv], [], f));
			if (a.vt === 8192 && (i.vt === 2 || i.vt === 3))
				return a.v instanceof LazyArray ? a.v.ensure([i.v], f.run) : a.v.get1(i.v);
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
		const only = args.length === 1 && !args[0]?.name ? parts[0] : undefined;
		if (only && !mayDrop(x.ctx, [args[0]?.value], value))
			return storeElement(base, only, converted);
		const last = isPlain(x.ctx, target);
		return indexed(x, base, args, access, notedAs(value, converted), true, false, type, last);
	}
	return indexed(x, base, args, access, value, rhsFirst, false, type, isPlain(x.ctx, target));
}

/** `a(i) = value` where neither the index nor the value runs code: the value comes first. */
function storeElement(base: Eval, index: Part<Value>, value: Eval): Eval {
	const put = (f: Frame, a: Value, i: Value, v: Value): MaybeValue => {
		if (a.vt !== 8192 || (i.vt !== 2 && i.vt !== 3)) return indexValue(a, [i], [], f, 'let', v);
		a.v.set1(i.v, v);
		return EMPTY;
	};
	const at = (f: Frame, a: Value, v: Value): MaybeValue => {
		const i = index(f);
		return i instanceof Promise ? i.then((iv) => put(f, a, iv, v)) : put(f, a, i, v);
	};
	const store = (f: Frame, v: Value): MaybeValue => {
		const a = base(f);
		return a instanceof Promise ? a.then((av) => at(f, av, v)) : at(f, a, v);
	};
	return (f) => {
		const v = value(f);
		return v instanceof Promise ? v.then((given) => store(f, given)) : store(f, v);
	};
}

export function dynamicCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
	basic = false,
): Eval {
	const type = x.ctx.typeOf(target);
	const last = !basic && isPlain(x.ctx, target);
	return indexed(x, x.value(target), args, access, value, false, basic, type, last);
}

/** The instance an early-bound member is called on: error 91 for Nothing, 13 for another object. */
function instanceOf(v: Value): ClassInstance {
	if (v.vt !== 9 || v.v === null) throw new VbaRuntimeError(91);
	const o = classInstanceOf(v);
	if (!o) throw new VbaRuntimeError(13);
	return o;
}
