// Calls and indexes ([MS-VBAL] 5.6.13, 5.4.2.2): compiles each `Invocation` kind the binder chose:
// a procedure of the project, a library function, an array element, a member of a run-time
// object, or the default member / element decided at run time.
import type { Argument, Expression, Statement } from '../../lang/index';
import { VbaRuntimeError, lenOfType, notSupported, type Value } from '../../runtime/index';
import type { Binding, BoundProcedure, Invocation, PropertyGroup } from '../../semantic/index';
import type { Frame } from '../frame';
import { indexOf, indexValue, member, objectOf } from '../objects/members';
import { scalarOf } from '../ops';
import { TempCell } from '../storage';
import { collect, lateArgs, libraryArgs, siteArgs, type Part } from './args';
import type { Access, Compiler, Eval } from './types';

const fail =
	(n: number, what?: string): Eval =>
	() => {
		throw new VbaRuntimeError(n, what);
	};

/** The procedure of a group an access runs: Function/Get to read, Sub to call, Let or Set. */
export function procedureFor(group: PropertyGroup, access: Access): BoundProcedure | null {
	switch (access) {
		case 'get':
			return group.reader;
		case 'call':
			return group.method ?? group.get;
		case 'let':
			return group.let;
		case 'set':
			return group.set;
	}
}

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
			return () => notSupported(`Calling the DLL procedure ${inv.symbol.name} (Declare)`);
		case 'library': {
			const sized = typedLength(x, inv.entry.name, inv.site);
			if (sized) return () => sized;
			const call = x.ctx.services.library.compile(inv.entry, x.ctx.module);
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
	site: import('../../semantic/index').CallSite,
	access: Access,
	value: Eval | undefined,
): Eval {
	const proc = procedureFor(group, access);
	if (!proc) return fail(access === 'get' ? 451 : 438);
	const b: Binding | undefined = x.ctx.binding(target);
	const self = b?.kind === 'procedure' && b.receiver === 'self';
	const services = x.ctx.services;
	const argsOf = siteArgs(x, site);
	const run = (f: Frame, refs: (import('../../runtime/index').Ref | null)[], rest: Value[]) =>
		services.invoke(proc, refs, rest, self ? f.instance : null, f.run);
	if (!value)
		return (f) => {
			const a = argsOf(f);
			if (a instanceof Promise) return a.then((r) => run(f, r.refs, r.rest));
			return run(f, a.refs, a.rest);
		};
	return (f) => {
		const v = value(f);
		const go = (rhs: Value) => {
			const a = argsOf(f);
			const withValue = (r: {
				refs: (import('../../runtime/index').Ref | null)[];
				rest: Value[];
			}) => run(f, [...r.refs, new TempCell(rhs)], r.rest);
			return a instanceof Promise ? a.then(withValue) : withValue(a);
		};
		return v instanceof Promise ? v.then(go) : go(v);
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
			const i = only(f);
			if (a instanceof Promise || i instanceof Promise)
				return Promise.all([a, i]).then(([av, iv]) => indexValue(av, [iv], [], f));
			if (a.vt === 8192 && (i.vt === 2 || i.vt === 3)) return a.v.get([i.v]);
			if (a.vt === 8192) {
				const s = scalarOf(i);
				if (!(s instanceof Promise)) return a.v.get([indexOf(s, f.session)]);
			}
			return indexValue(a, [i], [], f);
		};
	}
	return dynamicCall(x, target, args, access, value);
}

function dynamicCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
): Eval {
	return indexed(x, x.value(target), args, access, value);
}

/** Indexes a value at run time: an array element, or the default member with the arguments. */
function indexed(
	x: Compiler,
	base: Eval,
	args: readonly Argument[],
	access: Access,
	value: Eval | undefined,
): Eval {
	const parts = indexParts(x, args);
	return (f) => {
		const a = base(f);
		const go = (av: Value): ReturnType<Eval> => {
			const list = collect(parts, f);
			const withArgs = (vals: Value[]) => {
				const refs = av.vt === 9 ? vals.map((v) => new TempCell(v)) : [];
				if (!value) return indexValue(av, vals, refs, f, access === 'call' ? 'get' : access);
				const rhs = value(f);
				return rhs instanceof Promise
					? rhs.then((r) => indexValue(av, vals, refs, f, access, r))
					: indexValue(av, vals, refs, f, access, rhs);
			};
			return list instanceof Promise ? list.then(withArgs) : withArgs(list);
		};
		return a instanceof Promise ? a.then(go) : go(a);
	};
}

function memberCall(
	x: Compiler,
	target: Expression,
	args: readonly Argument[],
	name: string,
	access: Access,
	value: Eval | undefined,
): Eval {
	const argsOf = lateArgs(x, args);
	const rhsOf = value ?? (() => undefined as unknown as Value);
	const b = x.ctx.binding(target);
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
			const a = argsOf(f);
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

/**
 * `Len(v)` / `LenB(v)` of a variable declared with a numeric, Boolean or Date type: the size of
 * the type in bytes, not the length of its text ([MS-VBAL] 6.1.2.11.1.15).
 */
function typedLength(
	x: Compiler,
	name: string,
	site: import('../../semantic/index').CallSite,
): Value | null {
	const lower = name.toLowerCase();
	if (lower !== 'len' && lower !== 'lenb') return null;
	const e = site.params[0]?.expression;
	if (!e || e.kind !== 'Name') return null;
	const k = x.ctx.binding(e)?.kind;
	if (k !== 'variable' && k !== 'param') return null;
	const t = x.ctx.typeOf(e);
	if (t.kind !== 'scalar' || t.vt === 8) return null;
	return lenOfType(t.vt);
}
