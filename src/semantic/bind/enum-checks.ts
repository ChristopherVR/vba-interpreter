// Enum blocks ([MS-VBAL] 5.2.3.4): at least one member, each named once, with a value that is a
// constant and a Long.
import type { Binding } from '../bindings';
import { NumericConstants, toWhole, varyingPart } from './constant-expressions';
import type { BindContext } from './context';
import type { DeclarationContext } from './declaration-context';

/** Whether a name is a member of two Enums of one module, so that it must be written `Enum.Name`. */
export function isSharedEnumMember(ctx: BindContext, found: Binding | 'ambiguous'): boolean {
	if (found === 'ambiguous' || found.kind !== 'enumMember') return false;
	const { module, name } = found.symbol;
	const owner = ctx.scope.project.module(module);
	return owner?.sharedEnumMembers.has(name.toLowerCase()) === true;
}

export function checkEnums(ctx: DeclarationContext): void {
	const { table } = ctx.tables;
	const numbers = new NumericConstants(table);
	for (const e of ctx.module.enums) {
		const { declaration } = e;
		if (declaration.members.length === 0) ctx.report('empty-enum', declaration.name.span);
		const names = new Set<string>();
		for (const { name, value } of declaration.members) {
			const key = name.name.toLowerCase();
			if (key !== '' && names.has(key)) ctx.report('ambiguous-name', name.span, name.name);
			names.add(key);
			if (!value) continue;
			const varying = varyingPart(table, value, false);
			if (varying) {
				ctx.report('constant-expression-required', varying.span);
				continue;
			}
			const type = table.types.get(value);
			if (type?.kind === 'scalar' && type.name === 'String') {
				ctx.report('invalid-inside-enum', value.span);
				continue;
			}
			const n = numbers.valueOf(value);
			if (n !== undefined && (toWhole(n) < -2147483648 || toWhole(n) > 2147483647))
				ctx.report('overflow', value.span);
		}
	}
}
