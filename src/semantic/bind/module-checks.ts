// Repeated `#Const` names, and which declarations take `Friend` ([MS-VBAL] 3.4.1, 5.3.1.1).
import type { DeclarationContext } from './declaration-context';

/** `#Const` names given a second value (`checkModuleRules` covers Option and Def statements). */
export function checkDirectives(ctx: DeclarationContext): void {
	const { directives } = ctx.module.ast;
	const constants = new Map<string, unknown>();
	for (const d of directives) {
		// A `#Const` in a branch that is not compiled has no value.
		if (d.directive !== 'Const' || !d.name || d.value === null) continue;
		const key = d.name.toLowerCase();
		if (constants.has(key) && constants.get(key) !== d.value)
			ctx.report('duplicate-definition', d.span);
		else constants.set(key, d.value);
	}
}

/** `Friend` belongs to procedures (`checkModuleRules` refuses those of a standard module). */
export function checkFriend(ctx: DeclarationContext): void {
	for (const member of ctx.module.ast.members) {
		if (!('scope' in member) || member.scope !== 'Friend') continue;
		if (member.kind !== 'ProcedureDeclaration') ctx.report('syntax-error', member.span);
	}
}
