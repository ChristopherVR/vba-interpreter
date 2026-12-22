// What a name may stand for ([MS-VBAL] 5.6.10, 5.6.12): modules, projects, Enum types and records
// are no values, a type-declaration character agrees with the declaration, a qualifier is an
// object or a record, and `New` and `AddressOf` take only some names.
import type { NameRef, TypeRef } from '../../lang/index';
import type { Expression } from '../../lang/index';
import type { Binding } from '../bindings';
import { builtInMembers, hasMember, objectMembers } from '../library/members';
import type { BoundModule } from '../module';
import type { ProjectScope } from '../scope';
import { SUFFIX_TYPES, type StaticType } from '../types';
import type { TypeResolver } from '../types-resolve';
import { isStorage } from './array-checks';
import type { BindContext } from './context';
import type { NameUse } from './names';

/** A module's, project's or Enum's name used as a value or called. */
export function checkNameUse(ctx: BindContext, ref: NameRef, b: Binding, use: NameUse): void {
	if (ctx.module.basic || use === 'qualifier') return;
	const called = use === 'call' || use === 'callee';
	if (b.kind === 'module') {
		// A document module without a host object is still an object of the document.
		if (b.module.kind !== 'standard') return;
		ctx.report(called ? 'expected-procedure-not-module' : 'expected-variable-not-module', ref.span);
	} else if (b.kind === 'enum') ctx.report('expected-variable-not-enum', ref.span);
	else if (b.kind === 'libraryObject' && b.entry.name === 'VBA')
		ctx.report(
			called ? 'expected-procedure-not-project' : 'expected-variable-not-project',
			ref.span,
		);
}

/** The declared type a name's type-declaration character has to agree with. */
function declaredType(b: Binding): StaticType | undefined {
	switch (b.kind) {
		case 'variable':
		case 'param':
		case 'implicit':
		case 'result':
			return b.symbol.type;
		case 'udtField':
			return b.field.type;
		case 'const':
			return b.symbol.type ?? undefined;
		case 'procedure':
			return b.group.reader?.returnType ?? undefined;
		case 'declare':
			return b.symbol.returns ?? undefined;
		default:
			return undefined;
	}
}

function agrees(type: StaticType, suffix: string): boolean {
	const t = type.kind === 'array' ? type.element : type;
	if (t.kind !== 'scalar') return false;
	const name = SUFFIX_TYPES[suffix];
	// A LongPtr is a Long or a LongLong, as the platform has it.
	return t.name === name || (t.name === 'LongPtr' && (name === 'LongLong' || name === 'Long'));
}

/**
 * Library functions that [MS-VBAL] 6.1.2 declares as Variant and that never give a String: no
 * type-declaration character fits them.
 */
const VARIANT_ONLY: ReadonlySet<string> = new Set([
	'Abs',
	'CDec',
	'CVDate',
	'CVErr',
	'CVar',
	'DateAdd',
	'DateSerial',
	'DateValue',
	'Fix',
	'Int',
	'Now',
	'TimeSerial',
	'TimeValue',
]);
/** Results the reference gives as an enumeration, whose number type is not certain. */
const ENUM_RESULTS: ReadonlySet<string> = new Set(['Calendar', 'IMEStatus', 'VarType']);

/** `Asc$`, `Left%`: false only where the library's declaration is certain. */
function libraryAgrees(
	entry: Extract<Binding, { kind: 'libraryFunction' }>['entry'],
	suffix: string,
	hasTwin: (name: string) => boolean,
): boolean {
	if (ENUM_RESULTS.has(entry.name) || entry.name.endsWith('$')) return true;
	if (VARIANT_ONLY.has(entry.name)) return false;
	if (entry.returns.kind === 'scalar') return agrees(entry.returns, suffix);
	return suffix === '$' || !hasTwin(entry.name);
}

/** `x$` where `x` is declared as another type; `x` where `x$` declared it without a statement. */
export function checkTypeCharacter(
	ctx: BindContext,
	ref: NameRef,
	b: Binding,
	hasTwin: (name: string) => boolean = () => false,
): void {
	if (ctx.module.basic) return;
	const { suffix } = ref;
	if (b.kind === 'implicit') {
		const { type } = b.symbol;
		if (suffix === null) {
			const plain = ctx.types.declared({ ...ref, suffix: null }, null, null, ctx.module);
			if (type.kind === 'scalar' && (plain.kind !== 'scalar' || plain.vt !== type.vt))
				ctx.report('type-character-required', ref.span);
		} else if (!agrees(type, suffix))
			ctx.report(
				type.kind === 'variant' ? 'type-character-not-allowed' : 'type-character-mismatch',
				ref.span,
			);
		return;
	}
	if (suffix === null) return;
	if (b.kind === 'libraryFunction') {
		if (!libraryAgrees(b.entry, suffix, hasTwin)) ctx.report('type-character-mismatch', ref.span);
		return;
	}
	const type = declaredType(b);
	if (type && !agrees(type, suffix)) ctx.report('type-character-mismatch', ref.span);
}

/**
 * In a form or document module the name of a library function may be a control's or a member's
 * (a text box called `Date`), which only the host knows.
 */
export const mayBeControl = (ctx: BindContext, b: Binding | null | undefined): boolean =>
	b?.kind === 'libraryFunction' && (ctx.module.kind === 'form' || ctx.module.kind === 'document');

/** `n.Member` and `n!Key` where `n` is declared as a single value or an array. */
export function checkQualifier(
	ctx: BindContext,
	e: Expression,
	b: Binding | null | undefined,
	type: StaticType,
): boolean {
	if (mayBeControl(ctx, b)) return false;
	if (ctx.module.basic || (type.kind !== 'scalar' && type.kind !== 'array')) {
		// Error without its argument is the text of the last error.
		if (b?.kind !== 'libraryFunction' || b.entry.name !== 'Error' || ctx.module.basic) return false;
	} else {
		const certain =
			isStorage(b ?? undefined) ||
			b?.kind === 'const' ||
			b?.kind === 'libraryConstant' ||
			b?.kind === 'enumMember' ||
			b?.kind === 'libraryFunction' ||
			ctx.table.invocations.get(e)?.kind === 'index';
		if (!certain) return false;
	}
	ctx.report('invalid-qualifier', e.span);
	return true;
}

/** A member the declared built-in class (`As Collection`), `Err` or `Debug` does not have. */
export function lacksMember(
	ctx: BindContext,
	owner: StaticType | 'Err' | 'Debug',
	name: string,
): boolean {
	if (ctx.module.basic) return false;
	const known =
		typeof owner === 'string'
			? objectMembers(owner)
			: owner.kind === 'object'
				? builtInMembers(owner)
				: undefined;
	return known !== undefined && !hasMember(known, name);
}

/** `c.Remove` without its argument, for a member of a built-in class, `Err` or `Debug`. */
export function checkMemberArguments(
	ctx: BindContext,
	b: Binding | undefined,
	given: number,
	at: Expression,
): void {
	if (ctx.module.basic) return;
	const known =
		b?.kind === 'errMember'
			? objectMembers('Err')
			: b?.kind === 'debugMember'
				? objectMembers('Debug')
				: b?.kind === 'member' && !b.dictionary && b.objectType.kind === 'object'
					? builtInMembers(b.objectType)
					: undefined;
	if (!known || (b?.kind !== 'errMember' && b?.kind !== 'debugMember' && b?.kind !== 'member'))
		return;
	if (given < (known.get(b.name.toLowerCase()) ?? 0)) ctx.report('argument-not-optional', at.span);
}

/** Whether `New` names something that no object can be created from. */
export function isNotCreatable(
	types: TypeResolver,
	project: ProjectScope,
	type: TypeRef,
	from: BoundModule,
): boolean {
	const t = types.named(type, from);
	if (t.kind !== 'object') return true;
	if (type.builtin === 'Object') return true;
	return (
		type.parts.length === 1 &&
		t.classModule === null &&
		t.dataStruct === undefined &&
		project.module(type.parts[0]?.name ?? '')?.kind === 'standard'
	);
}

/** `AddressOf name`: only a procedure of a standard module has an address to give. */
export function isBadAddress(b: Binding | undefined): boolean {
	if (b?.kind === 'procedure') return b.group.module.kind !== 'standard';
	return b?.kind === 'declare' || b?.kind === 'libraryFunction' || b?.kind === 'member';
}
