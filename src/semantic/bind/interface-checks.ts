// `Implements` ([MS-VBAL] 5.2.4.2, 5.3.1.9): where it may stand, which classes can be an interface,
// and whether each implementing procedure has the signature of the member it implements.
import type { BoundModule } from '../module';
import type { BoundProcedure } from '../procedure';
import type { DeclarationContext } from './declaration-context';
import { certainlyDiffer, parametersDiffer } from './signatures';

/** Class_Initialize and Class_Terminate belong to the class, not to its interface. */
const LIFECYCLE = new Set(['class_initialize', 'class_terminate']);

export function checkImplements(ctx: DeclarationContext): void {
	const m = ctx.module;
	const seen = new Set<string>();
	for (const member of m.ast.members) {
		if (member.kind !== 'ImplementsStatement') continue;
		if (m.kind === 'standard') {
			ctx.report('only-valid-in-object-module', member.span);
			continue;
		}
		const name = member.type.parts.at(-1)?.name ?? member.type.name;
		const key = name.toLowerCase();
		const face = m.implements.find((i) => i.name.toLowerCase() === key);
		if (!face) continue;
		if (face === m) ctx.report('invalid-interface', member.span);
		else if (seen.has(key)) ctx.report('duplicate-declaration', member.type.span, name);
		else if (hasUnderscore(face)) ctx.report('interface-underscore', member.span);
		else checkMembers(ctx, face);
		seen.add(key);
	}
}

function hasUnderscore(face: BoundModule): boolean {
	for (const [key, group] of face.groups)
		if (group.isPublic && key.includes('_') && !LIFECYCLE.has(key)) return true;
	return face.variables.some((v) => v.isPublic && v.name.includes('_'));
}

function checkMembers(ctx: DeclarationContext, face: BoundModule): void {
	for (const [key, group] of face.groups) {
		const mine = ctx.module.groups.get(`${face.name.toLowerCase()}_${key}`);
		for (const part of ['method', 'get', 'let', 'set'] as const) {
			const expected = group[part];
			const actual = mine?.[part];
			if (expected?.isPublic && actual && !implementsMember(expected, actual))
				ctx.report('signature-mismatch', actual.declaration.name.span);
		}
	}
}

function implementsMember(expected: BoundProcedure, actual: BoundProcedure): boolean {
	const takesValue = expected.kind === 'PropertyLet' || expected.kind === 'PropertySet';
	if (expected.kind !== actual.kind) return false;
	if (parametersDiffer(expected.params, actual.params, takesValue)) return false;
	const [a, b] = [expected.returnType, actual.returnType];
	return !a || !b || !certainlyDiffer(a, b);
}
