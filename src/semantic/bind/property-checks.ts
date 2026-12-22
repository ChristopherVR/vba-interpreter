// The Property procedures of one property ([MS-VBAL] 5.3.1.7): Let and Set take the value last, and
// their other parameters are those of Get. Parameter names are not compared.
import type { BoundProcedure, PropertyGroup } from '../procedure';
import type { ParamSymbol } from '../symbols';
import type { DeclarationContext } from './declaration-context';
import { certainlyDiffer } from './signatures';

export function checkProperties(ctx: DeclarationContext): void {
	for (const group of ctx.module.groups.values()) {
		const writers = [group.let, group.set].filter((p) => p !== null);
		const missing = writers.filter((p) => !hasValue(p));
		for (const p of missing)
			ctx.report('property-argument-required', p.declaration.name.span, p.name);
		if (missing.length > 0) continue;
		const odd = inconsistent(group);
		if (odd) ctx.report('inconsistent-property', odd.declaration.name.span);
	}
}

/** The value parameter is there, and is one the assignment always fills. */
function hasValue(p: BoundProcedure): boolean {
	const value = p.params.at(-1);
	return value !== undefined && !value.optional && !value.paramArray;
}

/** The parameters before the value. */
const indexes = (p: BoundProcedure): readonly ParamSymbol[] => p.params.slice(0, -1);

function indexesDiffer(a: readonly ParamSymbol[], b: readonly ParamSymbol[]): boolean {
	return (
		a.length !== b.length || a.some((p, i) => certainlyDiffer(p.type, (b[i] as ParamSymbol).type))
	);
}

/** The later written of the first two procedures that do not go together, if any. */
function inconsistent(group: PropertyGroup): BoundProcedure | undefined {
	const { get, let: assign, set } = group;
	const value = set?.params.at(-1)?.type;
	if (set && value && value.kind !== 'variant' && value.kind !== 'object') return set;
	const later = (a: BoundProcedure, b: BoundProcedure): BoundProcedure =>
		a.declaration.span.start.offset > b.declaration.span.start.offset ? a : b;
	if (get && assign) {
		const assigned = assign.params.at(-1)?.type;
		if (
			indexesDiffer(get.params, indexes(assign)) ||
			(assigned && get.returnType && certainlyDiffer(assigned, get.returnType))
		)
			return later(get, assign);
	}
	if (get && set && indexesDiffer(get.params, indexes(set))) return later(get, set);
	if (assign && set && indexesDiffer(indexes(assign), indexes(set))) return later(assign, set);
	return undefined;
}
