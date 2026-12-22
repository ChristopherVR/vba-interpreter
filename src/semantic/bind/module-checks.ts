// What a module may say only once, and which declarations take `Friend` ([MS-VBAL] 3.4.1, 5.2.1,
// 5.2.2, 5.3.1.1).
import type { DeclarationContext } from './declaration-context';

/** Option statements, DefType letters and `#Const` names that repeat. */
export function checkDirectives(ctx: DeclarationContext): void {
	const { members, directives } = ctx.module.ast;
	const options = new Set<string>();
	const letters = new Set<number>();
	for (const member of members) {
		switch (member.kind) {
			case 'OptionBase':
			case 'OptionCompare':
			case 'OptionExplicit':
			case 'OptionPrivateModule':
				if (options.has(member.kind)) ctx.report('duplicate-option', member.span);
				options.add(member.kind);
				break;
			case 'DefTypeStatement':
				for (const r of member.ranges) {
					const [a, b] = [r.from.charCodeAt(0), r.to.charCodeAt(0)];
					let overlaps = false;
					// Each end is one letter, so a range has at most 26.
					for (let c = Math.min(a, b); c <= Math.max(a, b); c++) {
						overlaps ||= letters.has(c);
						letters.add(c);
					}
					if (overlaps) ctx.report('duplicate-deftype', r.span);
				}
				break;
			default:
		}
	}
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

/** `Friend` belongs to the procedures of object modules. */
export function checkFriend(ctx: DeclarationContext): void {
	for (const member of ctx.module.ast.members) {
		if (!('scope' in member) || member.scope !== 'Friend') continue;
		if (member.kind !== 'ProcedureDeclaration') ctx.report('syntax-error', member.span);
		else if (ctx.module.kind === 'standard')
			ctx.report('only-valid-in-object-module', member.name.span);
	}
}
