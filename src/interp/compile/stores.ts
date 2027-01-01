// Assignments ([MS-VBAL] 5.4.3.8 Let, 5.4.3.9 Set): to a variable, element or field; to a Property
// Let/Set of the project; to a member or default member of a run-time object; to a name resolved
// at run time. Let follows the rules of the place it stores to (runtime/let-member.ts), Set
// requires an object.
import type {
	AssignmentStatement,
	Expression,
	DictionaryAccess,
	MemberAccess,
} from '../../lang/index';
import {
	EMPTY,
	VbaRuntimeError,
	vStr,
	type LetPlace,
	type Ref,
	type Value,
} from '../../runtime/index';
import {
	basicAssignment,
	isVariant,
	type VariableSymbol,
	type ParamSymbol,
} from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { whileHeld } from '../holding';
import { letRef, member, objectOf } from '../objects/members';
import { scalarOf } from '../ops';
import { ArrayCell, LentCell, TempCell, type ScalarCell } from '../storage';
import { asDate } from './date-store';
import { asCurrency } from './double-expression';
import { inVariant, lockedValue } from './locked';
import { dynamicStore, libraryStore } from './name-stores';
import { dynamicCall, invocationValue } from './calls';
import { callsCode, mayDrop, noted, runsCode } from './held';
import { checked, checkedOn, fieldType, isEarly, tryConversion } from './receiver';
import type { Compiler, Eval } from './types';
import { ownScalar, variableRef } from './variables';

/**
 * The right-hand side as Let or Set sees it: a Let's value as it is (each place decides how much of
 * an object's default member it reads), a Set's checked to be an object.
 */
export function rhs(x: Compiler, e: Expression, kind: 'let' | 'set'): Eval {
	const v = x.value(e);
	if (kind === 'let') return v;
	return (f) => {
		const r = v(f);
		if (r instanceof Promise) return r.then(requireObject);
		return requireObject(r);
	};
}

function requireObject(v: Value): Value {
	if (v.vt !== 9) throw new VbaRuntimeError(424);
	return v;
}

/** Stores into a reference once the value is known: Let by the place's rules, Set as it is. */
function storeRef(x: Compiler, target: Expression, kind: 'let' | 'set', value: Eval): Eval {
	const ref = x.ref(target);
	const drops = runsCode(x.ctx, target);
	return (f) => {
		const v = value(f);
		const put = (val: Value): MaybeValue => {
			const at = (cell: Ref): MaybeValue => {
				if (kind === 'let') return letRef(cell, val, f.run);
				cell.set(val);
				return EMPTY;
			};
			const r = ref(f);
			return r instanceof Promise ? r.then(at) : at(r);
		};
		// Finding the place may drop what held the value.
		const on = drops ? (val: Value) => whileHeld(val, () => put(val)) : put;
		return v instanceof Promise ? v.then(on) : on(v);
	};
}

function variableStore(
	x: Compiler,
	sym: VariableSymbol | ParamSymbol,
	kind: 'let' | 'set',
	value: Eval,
): Eval {
	const ref = variableRef(x.ctx, sym);
	if (sym.kind === 'param' && sym.passing !== 'ByVal' && isVariant(sym.type))
		return parameterStore(x, sym, kind, value);
	const own = kind === 'let' ? ownScalar(sym) : null;
	if (own !== null) {
		const store = (f: Frame, v: Value): MaybeValue => {
			const cell = f.slots[own] as ScalarCell;
			if (v.vt === 9) return letRef(cell, v, f.run, 'typed');
			cell.set(v);
			return EMPTY;
		};
		return (f) => {
			const v = value(f);
			return v instanceof Promise ? v.then((val) => store(f, val)) : store(f, v);
		};
	}
	if (kind === 'let') {
		const kind: LetPlace =
			sym.type.kind === 'object' ? 'object' : isVariant(sym.type) ? 'variant' : 'typed';
		return x.ctx.services.forms.variable(sym, (f) => {
			const v = value(f);
			if (v instanceof Promise) return v.then((val) => letRef(ref(f), val, f.run, kind));
			return letRef(ref(f), v, f.run, kind);
		});
	}
	return x.ctx.services.forms.variable(sym, (f) => {
		const v = value(f);
		if (v instanceof Promise)
			return v.then((val) => {
				ref(f).set(val);
				return EMPTY;
			});
		ref(f).set(v);
		return EMPTY;
	});
}

/** A ByRef Variant parameter, which may stand for an array variable of the caller. */
function parameterStore(x: Compiler, sym: ParamSymbol, kind: 'let' | 'set', value: Eval): Eval {
	const at = sym.slot;
	return x.ctx.services.forms.variable(sym, (f) =>
		andThen(value(f), (v): MaybeValue => {
			const cell = f.slots[at] as Ref;
			if (kind === 'let' && !(cell instanceof ArrayCell))
				return letRef(cell, v, f.run, cell instanceof LentCell ? 'object' : 'variant');
			if (!(cell instanceof ArrayCell)) cell.set(v);
			else if (kind === 'set') throw new VbaRuntimeError(13);
			else
				return andThen(scalarOf(v, f.run), (given) => {
					f.slots[at] = cell.assign(given);
					return EMPTY;
				});
			return EMPTY;
		}),
	);
}

/** Compiles `target = value` (kind `let`) or `Set target = value` (kind `set`). */
export function assignment(x: Compiler, s: AssignmentStatement): Eval {
	const b = x.ctx.binding(s.target);
	const invocation = x.ctx.invocation(s.target);
	const basic = basicAssignment(x.ctx.module, s, b, invocation);
	if (
		x.ctx.module.basic &&
		!s.explicitLet &&
		s.assignment === 'Let' &&
		s.target.kind === 'CallOrIndex'
	) {
		const { target, args } = s.target;
		if (invocation?.kind === 'dynamic')
			return dynamicCall(x, target, args, 'let', x.value(s.value), true);
		// With a host global scope the binder keeps possible member calls late-bound.
		// After the name has resolved to a local, it can hold an array like any Variant.
		const head = x.ctx.binding(target);
		if (invocation?.kind === 'member' && head?.kind === 'dynamic' && head.fallback) {
			const n = x.dynamics.of(head.name, head.document, head.fallback);
			const value = x.value(s.value);
			const local = dynamicCall(x, target, args, 'let', value, true);
			const host = assignTo(x, s.target, 'let', value);
			return (f) => (n.isLocal(f.run) ? local(f) : host(f));
		}
	}
	if (basic === 'variant' && b?.kind === 'dynamic')
		return dynamicStore(x, b, 'basic', x.value(s.value));
	const kind = s.assignment === 'Set' || basic === 'object' ? 'set' : 'let';
	// Direct Variant storage preserves an object reference without reading its
	// default property. For scalar values this is the same store that Let uses.
	const letParam =
		kind === 'let'
			? invocation?.kind === 'call' && !invocation.indexResult && !invocation.throughResult
				? invocation.group.let?.params.at(-1)?.type
				: b?.kind === 'procedure'
					? b.group.let?.params.at(-1)?.type
					: undefined
			: undefined;
	const to = kind === 'let' ? (letParam ?? x.ctx.typeOf(s.target)) : undefined;
	const cur = to && (asCurrency(x, s.value, to) ?? asDate(x, s.value, to));
	const group =
		b?.kind === 'procedure' ? b.group : invocation?.kind === 'call' ? invocation.group : null;
	const takes = group?.forAccess(kind)?.params.at(-1);
	if (
		group &&
		takes &&
		isVariant(takes.type) &&
		s.target.kind === 'CallOrIndex' &&
		inVariant(x, s.value)
	) {
		const calls = callsCode(
			x.ctx,
			s.target.args.map((a) => a.value),
			undefined,
		);
		if (calls) return assignTo(x, s.target, kind, noted(x.ctx, s.value, lockedValue(x, s.value)));
	}
	const value = noted(x.ctx, s.value, cur ?? rhs(x, s.value, lateSet(x, s.target) ? 'let' : kind));
	return assignTo(x, s.target, basic === 'variant' ? 'set' : kind, value);
}

/** A target whose own object is looked at before Set asks whether the value is an object. */
function lateSet(x: Compiler, target: Expression): boolean {
	const head = target.kind === 'CallOrIndex' ? target.target : target;
	const b = x.ctx.binding(head);
	if (b?.kind === 'procedure' && b.receiver === 'object') {
		const last = b.group.set?.params.at(-1);
		return last !== undefined && isVariant(last.type);
	}
	const kind = b?.kind;
	if (target.kind === 'CallOrIndex') return x.ctx.invocation(target)?.kind === 'member';
	return kind === 'member' || kind === 'errMember' || kind === 'debugMember';
}

/** `Err`, or `VBA.Err`. */
function isErr(x: Compiler, e: Expression): boolean {
	const b = x.ctx.binding(e);
	return b?.kind === 'libraryObject' && b.entry.name === 'Err';
}

/** `Err = 11` sets its default member, the number, and nothing else. */
const errStore =
	(x: Compiler, value: Eval): Eval =>
	(f) =>
		andThen(value(f), (v) => member(x.ctx.services.err, 'Number', 'let', [], undefined, f.run, v));

/** Compiles a store of an already prepared value (a For counter, a For Each element). */
export function assignTo(x: Compiler, target: Expression, kind: 'let' | 'set', value: Eval): Eval {
	const b = x.ctx.binding(target);
	switch (target.kind) {
		case 'Name':
			if (kind === 'let' && isErr(x, target)) return errStore(x, value);
			switch (b?.kind) {
				case 'variable':
				case 'param':
				case 'implicit':
				case 'result':
					return variableStore(x, b.symbol, kind, value);
				case 'procedure':
					return invocationValue(x, target, target, [], kind, value);
				case 'dynamic':
					return dynamicStore(x, b, kind, value);
				case 'libraryFunction':
					return libraryStore(x, b.entry, kind, value);
				case 'unresolved':
					return () => {
						throw new VbaRuntimeError(b.number);
					};
				default:
					return () => {
						throw new VbaRuntimeError(5, 'Invalid assignment target');
					};
			}
		case 'CallOrIndex': {
			if (kind === 'let' && target.args.length === 0 && isErr(x, target.target))
				return errStore(x, value);
			const inv = x.ctx.invocation(target);
			if (inv?.kind === 'dynamic' && inv.whole) return assignTo(x, target.target, kind, value);
			if (inv?.kind === 'library' || inv?.kind === 'declare')
				return () => {
					throw new VbaRuntimeError(5, 'Function call on left-hand side of assignment');
				};
			return invocationValue(x, target, target.target, target.args, kind, value);
		}
		case 'MemberAccess':
		case 'DictionaryAccess':
			if (kind === 'let' && isErr(x, target)) return errStore(x, value);
			return memberStore(x, target, kind, value);
		// `Me = x` assigns the default member of the instance.
		case 'Me':
			return (f) =>
				andThen(value(f), (v) => {
					if (!f.me) throw new VbaRuntimeError(91);
					return member(f.me, '', 'let', [], undefined, f.run, v);
				});
		default:
			return storeRef(x, target, kind, value);
	}
}

function memberStore(
	x: Compiler,
	target: MemberAccess | DictionaryAccess,
	kind: 'let' | 'set',
	value: Eval,
): Eval {
	const b = x.ctx.binding(target);
	switch (b?.kind) {
		case 'variable':
			return variableStore(x, b.symbol, kind, value);
		case 'libraryFunction':
			return libraryStore(x, b.entry, kind, value);
		case 'udtField':
			return storeRef(x, target, kind, value);
		case 'procedure':
			return invocationValue(x, target, target, [], kind, value);
		case 'member':
		case 'errMember':
		case 'debugMember': {
			const object = x.qualifier(target);
			const dictionary =
				target.kind === 'DictionaryAccess' || (b.kind === 'member' && b.dictionary);
			const name = dictionary ? '' : b.name;
			const key = target.kind === 'DictionaryAccess' ? target.key.name : b.name;
			const drops = mayDrop(x.ctx, [], value);
			const early = !dictionary && isEarly(x, target);
			const type = early ? fieldType(x, target) : undefined;
			// An object is looked for only once a value that calls something is there.
			const last = callsCode(x.ctx, [], value);
			return (f: Frame) => {
				const given = last ? value(f) : undefined;
				if (given) return andThen(given, (v) => whileHeld(v, () => on(f, v)));
				return on(f, undefined);
			};
			function on(f: Frame, known: Value | undefined): MaybeValue {
				const o = object(f);
				const put = (ov: Value): MaybeValue => {
					const v = known ?? value(f);
					const refs: Ref[] = dictionary ? [new TempCell(vStr(key))] : [];
					const store = (val: Value): MaybeValue => {
						if (ov.vt === 9 && ov.v !== null)
							return member(
								ov.v,
								name,
								kind,
								refs,
								undefined,
								f.run,
								checkedOn(ov, name, kind, val),
								early,
							);
						if (kind === 'set' && type?.kind === 'object') checked(kind, val);
						return andThen(kind === 'let' ? tryConversion(type, val, f) : undefined, () => {
							objectOf(ov);
							return EMPTY;
						});
					};
					// The default member of the value may drop the object too.
					const go = (val: Value): MaybeValue =>
						val.vt === 9 && kind === 'let' ? whileHeld(ov, () => store(val)) : store(val);
					return v instanceof Promise ? v.then(go) : go(v);
				};
				// The value may drop what held the object.
				const go = (ov: Value) => (drops && !known ? whileHeld(ov, () => put(ov)) : put(ov));
				return o instanceof Promise ? o.then(go) : go(o);
			}
		}
		default:
			return () => {
				throw new VbaRuntimeError(b?.kind === 'unresolved' ? b.number : 5);
			};
	}
}
