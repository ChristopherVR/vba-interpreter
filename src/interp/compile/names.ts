// Names and member accesses as values ([MS-VBAL] 5.6.10, 5.6.12): each `Binding` kind compiles to
// one closure. Calls of procedures and library functions without parentheses go to `invoke`.
import type { DictionaryAccess, Expression, MemberAccess, NameExpression } from '../../lang/index';
import {
	NOTHING,
	NULL_STR,
	VbaRuntimeError,
	letAs,
	vDbl,
	vLng,
	vObj,
	vStr,
	type Value,
} from '../../runtime/index';
import type { Binding, LibraryConstant, VariableSymbol } from '../../semantic/index';
import type { MaybeValue } from '../async';
import type { Frame } from '../frame';
import { member, objectOf } from '../objects/members';
import { procedureCall } from './calls';
import { FieldRef, TempCell, read, type ScalarCell } from '../storage';
import { isEarly } from './receiver';
import { fail, type Access, type Compiler, type Eval } from './types';
import { ownScalar, variableRef } from './variables';

export function libraryConstantValue(entry: LibraryConstant): Value {
	if (entry.value === '') return NULL_STR;
	if (typeof entry.value === 'string') return vStr(entry.value);
	if (entry.type.kind === 'scalar') return letAs(entry.type.vt, vDbl(entry.value));
	return vLng(entry.value);
}

/** The value of a bound name-like node; `access` is `call` when it stands alone as a statement. */
export function bindingValue(
	x: Compiler,
	node: Expression,
	b: Binding | undefined,
	access: Access,
): Eval {
	const services = x.ctx.services;
	switch (b?.kind) {
		case 'variable':
		case 'param':
		case 'implicit':
		case 'result': {
			const own = ownScalar(b.symbol);
			if (own !== null) return (f) => (f.slots[own] as ScalarCell).value;
			const ref = variableRef(x.ctx, b.symbol);
			// `Dim o As New C`: the first use creates the object, waiting for an asynchronous
			// Class_Initialize when there is one. A ByRef parameter may be such a variable.
			if (b.symbol.kind === 'param' ? b.symbol.type.kind !== 'scalar' : isAutoNew(b.symbol))
				return services.forms.variable(b.symbol, (f) => read(ref(f), f.run));
			return services.forms.variable(b.symbol, (f) => ref(f).get());
		}
		case 'const': {
			const symbol = b.symbol;
			let v: Value | undefined;
			return () => (v ??= services.constValue(symbol));
		}
		case 'enumMember': {
			const symbol = b.symbol;
			let v: Value | undefined;
			return () => (v ??= services.enumValue(symbol));
		}
		case 'libraryConstant': {
			const v = libraryConstantValue(b.entry);
			return () => v;
		}
		case 'procedure':
			// A property used as a qualifier (`Items.Add x`) carries no invocation of its own.
			if (!x.ctx.invocation(node))
				return procedureCall(
					x,
					node,
					b.group,
					{ params: [], rest: [] },
					access === 'call' ? 'get' : access,
					undefined,
				);
			return x.invoke(node, node, [], access);
		case 'libraryFunction':
		case 'declare':
			return x.invoke(node, node, [], access);
		case 'libraryObject': {
			if (b.entry.name !== 'Err' && b.entry.name !== 'Debug') return fail(424);
			const o = b.entry.name === 'Err' ? services.err : services.debug;
			const v = vObj(o);
			return () => v;
		}
		case 'hostGlobal': {
			const o =
				services.host.globals.get(b.name.toLowerCase()) ??
				(b.name.toLowerCase() === 'userforms' ? services.formInstances.loaded : undefined);
			if (!o) return fail(424);
			const v = vObj(o);
			return services.forms.use(o, () => v);
		}
		case 'documentObject': {
			const o = services.host.documentObjects.get(b.module.name.toLowerCase());
			return o ? services.forms.use(b.module.name, () => vObj(o)) : fail(424);
		}
		case 'class': {
			const m = b.module;
			if (!m.predeclared && m.kind !== 'form') return fail(424);
			return (f) => services.defaultInstance(m, f.run);
		}
		case 'me':
			return (f) => (f.me ? vObj(f.me) : NOTHING);
		case 'dynamic': {
			const n = x.dynamics.of(b.name, b.document, b.fallback);
			return (f) => x.dynamics.access(n, f, access, [], undefined);
		}
		case 'member':
		case 'errMember':
		case 'debugMember':
		case 'udtField':
			if (node.kind === 'MemberAccess' || node.kind === 'DictionaryAccess')
				return memberValue(x, node, access);
			return fail(51);
		case 'unresolved':
			return fail(
				b.number,
				b.number === 35 ? `Sub, Function or variable not defined: ${b.name}` : undefined,
			);
		case 'module':
		case 'project':
		case 'enum':
			return fail(424);
		default:
			return fail(51, 'Internal error: an unbound name');
	}
}

export function nameValue(x: Compiler, e: NameExpression, access: Access): Eval {
	return bindingValue(x, e, x.ctx.binding(e), access);
}

/** `object.member`, `.member` in a With block, `object!key`. */
export function memberValue(x: Compiler, e: MemberAccess | DictionaryAccess, access: Access): Eval {
	const b = x.ctx.binding(e);
	switch (b?.kind) {
		case 'udtField': {
			const object = x.qualifier(e);
			const i = b.index;
			return (f) => {
				const u = object(f);
				if (u instanceof Promise) return u.then((y) => udtField(y, i, f));
				return udtField(u, i, f);
			};
		}
		case 'member':
		case 'errMember':
		case 'debugMember': {
			const object = x.qualifier(e);
			if (e.kind === 'DictionaryAccess' || (b.kind === 'member' && b.dictionary)) {
				const key = vStr(e.kind === 'DictionaryAccess' ? e.key.name : b.name);
				return (f) => {
					const o = object(f);
					const read = (v: Value) =>
						member(objectOf(v), '', 'get', [new TempCell(key)], undefined, f.run);
					return o instanceof Promise ? o.then(read) : read(o);
				};
			}
			const name = b.name;
			const how = access === 'call' ? 'call' : 'get';
			const early = isEarly(x, e);
			const read = (v: Value, f: Frame) => {
				f.rank(v, 0);
				return member(objectOf(v), name, how, [], undefined, f.run, undefined, early);
			};
			return (f: Frame) => {
				const o = object(f);
				if (o instanceof Promise) return o.then((v) => read(v, f));
				return read(o, f);
			};
		}
		default:
			return bindingValue(x, e, b, access);
	}
}

const isAutoNew = (v: VariableSymbol): boolean => v.isNew && v.bounds === null;

function udtField(v: Value, i: number, f: Frame): MaybeValue {
	if (v.vt !== 36) throw new VbaRuntimeError(13);
	const value = v.v.values[i] as Value;
	return value.vt === 9 && value.v === null ? new FieldRef(v.v, i).ensure(f.run) : value;
}
