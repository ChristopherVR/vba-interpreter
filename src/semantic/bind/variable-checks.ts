// Variables and the fields of a Type ([MS-VBAL] 5.2.3.1): array bounds, the length of a
// fixed-length string and `As New`, and a local that takes its function's name.
import type { ArrayBound, AsClause, NameRef } from '../../lang/index';
import type { BoundProcedure } from '../procedure';
import type { VariableSymbol } from '../symbols';
import { NumericConstants, toWhole, varyingPart } from './constant-expressions';
import type { DeclarationContext } from './declaration-context';

/** VBA's limit on the dimensions of an array. */
export const MAX_DIMENSIONS = 60;
/** The longest fixed-length string. */
const MAX_FIXED_LENGTH = 65526;

export function checkVariables(ctx: DeclarationContext): void {
	const m = ctx.module;
	const numbers = new NumericConstants(ctx.tables.table);
	const variable = (v: VariableSymbol): void => {
		if (v.declaration)
			checkShape(ctx, numbers, v.declaration.name, v.bounds, v.declaration.asClause);
	};
	for (const v of m.variables) variable(v);
	for (const u of m.udts)
		for (const f of u.declaration.members)
			checkShape(ctx, numbers, f.name, f.dimensions?.bounds ?? null, f.asClause);
	for (const p of m.procedures) {
		checkResultName(ctx, p);
		for (const v of [...p.locals, ...p.statics]) {
			variable(v);
			if (v.declaration?.withEvents) ctx.report('syntax-error', v.declaration.span);
		}
	}
}

function checkShape(
	ctx: DeclarationContext,
	numbers: NumericConstants,
	name: NameRef,
	bounds: readonly ArrayBound[] | null,
	clause: AsClause | null,
): void {
	const { table } = ctx.tables;
	if (bounds && bounds.length > MAX_DIMENSIONS) ctx.report('too-many-dimensions', name.span);
	for (const b of bounds ?? []) {
		const varying =
			(b.lower && varyingPart(table, b.lower, false)) ?? varyingPart(table, b.upper, false);
		if (varying) {
			ctx.report('constant-expression-required', varying.span);
			continue;
		}
		const lower = b.lower ? numbers.valueOf(b.lower) : ctx.module.options.base;
		const upper = numbers.valueOf(b.upper);
		if (lower !== undefined && upper !== undefined && toWhole(lower) > toWhole(upper))
			ctx.report('range-has-no-values', b.span);
	}
	const length = clause?.fixedLength;
	if (!length) return;
	const varying = varyingPart(table, length, false);
	if (varying) {
		ctx.report('constant-expression-required', varying.span);
		return;
	}
	const n = numbers.valueOf(length);
	if (n !== undefined && (toWhole(n) < 1 || toWhole(n) > MAX_FIXED_LENGTH))
		ctx.report('invalid-string-length', length.span);
}

/** `Function F()` declares `F` in its own scope: a local of that name is declared twice. */
function checkResultName(ctx: DeclarationContext, p: BoundProcedure): void {
	if (!p.result) return;
	const key = p.name.toLowerCase();
	const names = [
		...[...p.locals, ...p.statics].flatMap((v) => (v.declaration ? [v.declaration.name] : [])),
		...p.consts.map((c) => c.nameRef),
	];
	for (const name of names)
		if (key !== '' && name.name.toLowerCase() === key)
			ctx.report('duplicate-declaration', name.span, name.name);
}
