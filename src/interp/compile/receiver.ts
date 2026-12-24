// The object of a member call. Office evaluates everything else of the call before it finds that
// there is no object (conformance case nothing_receiver): the right-hand side, the arguments, and
// for a variable of a class their conversion to the declared types, whose error then comes first.
import type { DictionaryAccess, Expression, MemberAccess } from '../../lang/index';
import { VbaRuntimeError, letAs, type Ref, type Value } from '../../runtime/index';
import type { ParamSymbol, StaticType } from '../../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { classInstanceOf } from '../objects/class-instance';
import { isCollection, storeItem } from '../objects/collection-store';
import { objectOf } from '../objects/members';
import { scalarOf } from '../ops';
import { TempCell } from '../storage';
import type { Access, Compiler } from './types';

const typeOfObject = (x: Compiler, e: MemberAccess | DictionaryAccess): StaticType | undefined =>
	e.object ? x.ctx.typeOf(e.object) : x.ctx.withBlock(e)?.subjectType;

/** Whether the object is declared as a class of the project, so that its members are known. */
export function isEarly(x: Compiler, e: Expression): boolean {
	if (e.kind !== 'MemberAccess') return false;
	const type = typeOfObject(x, e);
	return type?.kind === 'object' && type.classModule !== null;
}

/** The declared type of the public variable `e` names on an object of a known class. */
export function fieldType(x: Compiler, e: Expression): StaticType | undefined {
	if (e.kind !== 'MemberAccess') return undefined;
	const type = typeOfObject(x, e);
	if (type?.kind !== 'object' || !type.classModule) return undefined;
	const member = x.ctx.program.module(type.classModule)?.members.get(e.member.name.toLowerCase());
	return member && 'kind' in member && member.kind === 'variable' ? member.type : undefined;
}

/** Converts `v` as `type` would, for the error alone. */
export function tryConversion(
	type: StaticType | undefined,
	v: Value,
	f: Frame,
): MaybePromise<void> {
	if (type?.kind !== 'scalar') return undefined;
	return andThen(scalarOf(v, f.run), (x) => {
		letAs(type.vt, x, f.session);
	});
}

/** The error of a call without an object, once its arguments have been converted. */
export function withoutObject(
	params: readonly ParamSymbol[],
	refs: readonly (Ref | null)[],
	f: Frame,
	error: unknown,
): MaybePromise<never> {
	const plain = params.filter((p) => !p.paramArray);
	const from = (start: number): MaybePromise<never> => {
		for (let i = start; i < refs.length; i++) {
			const ref = refs[i];
			const param = plain[i];
			if (!ref || (param?.passing !== 'ByVal' && !(ref instanceof TempCell))) continue;
			const r = tryConversion(param?.type, ref.get(), f);
			if (r instanceof Promise) return r.then(() => from(i + 1));
		}
		throw error;
	};
	return from(0);
}

/** What `Set` stores has to be an object, which Office checks after the member's own object. */
export function checked(access: Access, v: Value | undefined): Value | undefined {
	if (access === 'set' && v && v.vt !== 9) throw new VbaRuntimeError(424);
	return v;
}

/**
 * `v(1) = x` on a Collection, whose error depends on how the variable is declared (conformance case
 * collection_stores). An item that is an object takes the value through its default member.
 */
export function collectionStore(
	type: StaticType,
	name: string,
	access: Access,
	v: Value,
	refs: readonly (Ref | null)[],
	value: Value,
	f: Frame,
	store: () => MaybeValue,
): MaybeValue {
	if (access !== 'let' && access !== 'set') return store();
	if (v.vt !== 9 || v.v === null || !isCollection(v.v)) return store();
	if (refs.length === 0 || (name !== '' && name.toLowerCase() !== 'item')) return store();
	const early = type.kind === 'object' && type.className?.toLowerCase() === 'collection';
	const reach = early ? 'early' : type.kind === 'variant' ? 'variant' : 'object';
	return storeItem(v.v, access, refs, value, f.run, reach);
}

/** `Set o.Name = 5`: Office looks for the member before it asks for an object. */
export function checkedOn(
	ov: Value,
	name: string,
	access: Access,
	v: Value | undefined,
	/** An early-bound public variable given arguments is indexed before the value is looked at. */
	indexed = false,
): Value | undefined {
	objectOf(ov);
	const instance = classInstanceOf(ov);
	if (indexed && instance?.hasField(name)) return v;
	if (access === 'set' && v && v.vt !== 9 && instance && !instance.hasMember(name))
		throw new VbaRuntimeError(438);
	return checked(access, v);
}
