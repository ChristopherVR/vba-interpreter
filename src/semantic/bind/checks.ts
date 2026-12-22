// The editor's type checks that need two bound expressions or a whole module ([MS-VBAL] 5.2.3,
// 5.4.2.3, 5.4.2.4, 5.4.3.8, 5.5.1): assignments to constants, loop control variables, records in
// Variants, objects without a usable default member, and what an object module may make public.
// Each check reports only what is certain from declared types; the rest is left to run time.
import type { AssignmentStatement, Expression, Span } from '../../lang/index';
import type { DiagnosticSink } from '../diagnostics';
import type { BoundModule } from '../module';
import type { PropertyGroup } from '../procedure';
import type { StaticType } from '../types';
import { isStorage } from './array-checks';
import type { BindContext } from './context';
import { checkAssignedValue, mismatchedAssignment } from './value-checks';

/** `K = 2`, `For K = ...`, `Set vbRed = ...`: a constant is never a target. */
export function checkTarget(ctx: BindContext, target: Expression): void {
	const b = ctx.table.bindings.get(target);
	if (b?.kind === 'const' || b?.kind === 'enumMember' || b?.kind === 'libraryConstant')
		ctx.report('constant-assignment', target.span);
}

/** The control variable of `For`: a number, a date or a Variant (plain Basic takes a Boolean). */
export function checkForVariable(ctx: BindContext, counter: Expression, type: StaticType): void {
	if (type.kind === 'variant') return;
	if (type.kind === 'scalar' && type.name !== 'String')
		if (type.name !== 'Boolean' || ctx.module.basic) return;
	ctx.report('type-mismatch', counter.span);
}

/** The control variable of `For Each`: a Variant, or an object when it does not walk an array. */
export function checkForEachVariable(
	ctx: BindContext,
	element: Expression,
	type: StaticType,
	collection: StaticType,
): void {
	if (ctx.module.basic || type.kind === 'variant') return;
	if (type.kind !== 'object') ctx.report('for-each-variable', element.span);
	else if (collection.kind === 'array') ctx.report('for-each-array-variable', element.span);
}

/** What `For Each` walks: no array of records or fixed-length strings, and no single value. */
export function checkForEachGroup(ctx: BindContext, e: Expression, type: StaticType): void {
	if (ctx.module.basic) return;
	if (isRecordArray(type)) ctx.report('for-each-record-array', e.span);
	else if (type.kind === 'scalar' || type.kind === 'udt') ctx.report('for-each-group', e.span);
}

/** `With 5`: the object of `With` is a record, an object or a Variant. */
export function checkWithObject(ctx: BindContext, e: Expression, type: StaticType): void {
	if (!ctx.module.basic && type.kind === 'scalar') ctx.report('with-object', e.span);
}

/** An array of records or of fixed-length strings, which no Variant can hold. */
const isRecordArray = (t: StaticType): boolean =>
	t.kind === 'array' &&
	(t.element.kind === 'udt' || (t.element.kind === 'scalar' && t.element.fixedLength !== null));

/** A record of a type from a module of the project cannot become a Variant, nor an array of them. */
export function checkVariantValue(ctx: BindContext, e: Expression, type: StaticType): void {
	if (ctx.module.basic) return;
	if (type.kind === 'udt') ctx.report('record-in-variant', e.span);
	else if (isRecordArray(type)) ctx.report('record-array-in-variant', e.span);
}

/** The class a declared type names, with its default member's reader, when the project has it. */
function defaultType(ctx: BindContext, type: StaticType): StaticType | undefined {
	if (type.kind !== 'object' || !type.classModule) return undefined;
	const member = ctx.scope.project.module(type.classModule)?.defaultMember;
	return member?.reader?.returnType ?? undefined;
}

/** What `target = value` and `Set target = value` refuse from the declared types alone. */
export function checkAssignment(
	ctx: BindContext,
	s: AssignmentStatement,
	target: StaticType,
	value: StaticType,
): void {
	if (ctx.module.basic || checkAssignedValue(ctx, s)) return;
	const of = ctx.table.bindings.get(s.target)?.kind;
	// A property's own parameter types decide what it takes.
	if (of === 'procedure' || of === 'member' || of === 'dynamic') return;
	if (s.assignment === 'Set') {
		if (s.target.kind === 'Me') ctx.report('invalid-me', s.target.span);
		if (target.kind === 'scalar') ctx.report('object-required', s.target.span);
		return;
	}
	if (target.kind === 'array' && target.fixed) ctx.report('assign-to-array', s.target.span);
	else if (target.kind === 'variant') checkVariantValue(ctx, s.value, value);
	else if (target.kind === 'scalar' && defaultType(ctx, value)?.kind === 'object')
		ctx.report('type-mismatch', s.value.span);
	else if (
		(isStorage(ctx.table.bindings.get(s.target)) ||
			ctx.table.invocations.get(s.target)?.kind === 'index') &&
		mismatchedAssignment(ctx, target, s.value, value)
	)
		ctx.report('type-mismatch', s.value.span);
}

/** `x = Foo` where `Foo` is a Sub: only a Function or Property Get has a value. */
export function checkRead(ctx: BindContext, e: Expression): void {
	const head = e.kind === 'CallOrIndex' ? e.target : e;
	if (head.kind !== 'Name' && head.kind !== 'MemberAccess') return;
	const b = ctx.table.bindings.get(head);
	if (b?.kind === 'procedure' && b.group.method?.kind === 'Sub')
		ctx.report('expected-function', head.span);
}

/** `a Is b`: each side is an object, or a Variant that may hold one. */
export function checkObjectOperand(ctx: BindContext, e: Expression, type: StaticType): void {
	if (type.kind !== 'variant' && type.kind !== 'object') ctx.report('type-mismatch', e.span);
}

/** `TypeOf e Is C`: an object, or a Variant that may hold one. */
export function checkTypeOf(ctx: BindContext, e: Expression, type: StaticType): void {
	if (!ctx.module.basic) checkObjectOperand(ctx, e, type);
}

/** `Implements I`: every public procedure and variable of `I` needs an `I_Name` counterpart. */
export function checkInterfaces(m: BoundModule, sink: DiagnosticSink): void {
	// A standard module implements nothing, and a class not itself (interface-checks.ts).
	if (m.kind === 'standard' && !m.basic) return;
	for (const face of m.implements) {
		if (face === m && !m.basic) continue;
		const at = m.ast.members.find(
			(x) =>
				x.kind === 'ImplementsStatement' &&
				(x.type.parts.at(-1)?.name ?? x.type.name).toLowerCase() === face.name.toLowerCase(),
		);
		const missing = missingMember(m, face);
		if (missing && at)
			sink.add(m.name, 'interface-member-missing', at.span, `${missing}|${face.name}`);
	}
}

function missingMember(m: BoundModule, face: BoundModule): string | undefined {
	const own = (name: string): PropertyGroup | undefined =>
		m.groups.get(`${face.name}_${name}`.toLowerCase());
	for (const group of face.groups.values()) {
		// An interface's own lifecycle handlers and event handlers are Private.
		const mine = own(group.name);
		for (const part of ['method', 'get', 'let', 'set'] as const)
			if (group[part]?.isPublic && !mine?.[part]) return group.name;
	}
	for (const v of face.variables)
		if (v.isPublic) {
			const mine = own(v.name);
			const writes = v.type.kind === 'object' ? mine?.set : mine?.let;
			if (!mine?.get || (v.type.kind !== 'variant' && !writes)) return v.name;
		}
	return undefined;
}

/** What a class, form or document module may not declare Public. */
export function checkPublicMembers(m: BoundModule, sink: DiagnosticSink): void {
	if (m.kind === 'standard' || m.basic) return;
	const refuse = (span: Span): void => sink.add(m.name, 'object-module-public', span);
	for (const member of m.ast.members) {
		switch (member.kind) {
			case 'VariableDeclaration':
				if (member.keyword !== 'Public' && member.keyword !== 'Global') break;
				for (const d of member.declarators)
					if (d.dimensions || d.asClause?.fixedLength) refuse(d.name.span);
				break;
			case 'ConstDeclaration':
				if (member.scope === 'Public' || member.scope === 'Global') refuse(member.span);
				break;
			case 'DeclareStatement':
				if (member.scope !== 'Private') refuse(member.span);
				break;
			case 'TypeDeclaration':
				if (member.scope !== 'Private') sink.add(m.name, 'object-module-type', member.span);
				break;
			default:
		}
	}
	for (const v of m.variables) {
		if (!v.isPublic || v.bounds || !v.declaration) continue;
		if (v.type.kind === 'udt') sink.add(m.name, 'object-module-record', v.declaration.span);
	}
}
