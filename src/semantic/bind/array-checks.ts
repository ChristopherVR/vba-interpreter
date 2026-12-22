// Compile errors of arrays ([MS-VBAL] 5.4.3.3, 5.4.3.4, 5.6.13): ReDim and Erase targets,
// subscripts of something that is no array, the number of dimensions, and what a ParamArray may be
// used for. Only declared types decide: a Variant or an object is left to run time.
import type { ArrayBound, Expression, ReDimClause } from '../../lang/index';
import type { Binding } from '../bindings';
import type { StaticType } from '../types';
import type { BindContext } from './context';

/** The most dimensions an array can be declared with. */
const MAX_DIMENSIONS = 60;

/** Whether a name is bound to storage with a declared type (not a call, an object or a host name). */
export const isStorage = (b: Binding | undefined): boolean =>
	b?.kind === 'variable' ||
	b?.kind === 'param' ||
	b?.kind === 'implicit' ||
	b?.kind === 'result' ||
	b?.kind === 'udtField';

const isConstant = (b: Binding | undefined): boolean =>
	b?.kind === 'const' || b?.kind === 'enumMember' || b?.kind === 'libraryConstant';

/** A single value by its declaration: never an array and never an object. */
const isSingle = (t: StaticType): boolean => t.kind === 'scalar' || t.kind === 'udt';

/** The ParamArray parameter an expression names (`a` or `a()`). */
export function isParamArray(ctx: BindContext, e: Expression): boolean {
	const node = e.kind === 'CallOrIndex' && e.args.length === 0 ? e.target : e;
	const b = ctx.table.bindings.get(node);
	return b?.kind === 'param' && b.symbol.paramArray;
}

/** Whether ReDim's `As` clause names another element type than the declaration. */
function changesElement(from: StaticType, to: StaticType): boolean {
	if (from.kind !== to.kind) return true;
	if (from.kind === 'scalar' && to.kind === 'scalar') return from.vt !== to.vt;
	if (from.kind === 'udt' && to.kind === 'udt') return from.udt !== to.udt;
	return false;
}

/** `ReDim target(bounds) As type`, once its target and type are bound. */
export function checkReDim(ctx: BindContext, clause: ReDimClause, type: StaticType): void {
	if (ctx.module.basic) return;
	const { target, bounds } = clause;
	const b = ctx.table.bindings.get(target);
	if (bounds.length > MAX_DIMENSIONS) ctx.report('too-many-dimensions', clause.span);
	if (isParamArray(ctx, target)) return ctx.report('invalid-paramarray-use', target.span);
	if (isConstant(b)) return;
	if (!isStorage(b)) return;
	if (b?.kind === 'implicit' && type.kind === 'variant')
		return ctx.report('invalid-redim', target.span);
	if (isSingle(type)) return ctx.report('expected-array', target.span);
	if (type.kind !== 'array') return;
	if (type.fixed) return ctx.report('array-already-dimensioned', target.span);
	// An array that ReDim itself declares has no other declaration to contradict.
	if (b?.kind === 'variable' && b.symbol.declaration === null) return;
	const as = ctx.table.redims.get(clause);
	if (as && changesElement(type.element, as)) ctx.report('array-element-type', target.span);
}

/** `Erase target`. */
export function checkErase(ctx: BindContext, target: Expression, type: StaticType): void {
	if (ctx.module.basic) return;
	if (isParamArray(ctx, target)) ctx.report('invalid-paramarray-use', target.span);
	else if (isStorage(ctx.table.bindings.get(target)) && isSingle(type))
		ctx.report('expected-array', target.span);
}

/**
 * `target(args)`, or `target args` as a statement, where the target is a variable or a constant: a
 * single value has no elements, and an array has one subscript for each dimension.
 */
export function checkSubscripts(
	ctx: BindContext,
	target: Expression,
	type: StaticType,
	args: number,
	isStatement: boolean,
): void {
	if (ctx.module.basic) return;
	const b = ctx.table.bindings.get(target);
	if (isStatement && target.kind === 'Name' && b?.kind !== 'udtField' && isStorage(b)) {
		if (isSingle(type) || (type.kind === 'array' && args === 0))
			return ctx.report('expected-procedure-not-variable', target.span);
	}
	if (args === 0) return;
	if (isConstant(b) || (isStorage(b) && isSingle(type)))
		return ctx.report('expected-array', target.span);
	if (isStorage(b) && type.kind === 'array' && type.rank !== null && type.rank !== args)
		ctx.report('wrong-number-of-dimensions', target.span);
}

/** The value of a bound written as a whole number, perhaps with a sign. */
function literalBound(e: Expression): number | undefined {
	if (e.kind === 'NumberLiteral') return Number.isSafeInteger(e.value) ? e.value : undefined;
	if (e.kind !== 'Unary' || e.operator === 'Not' || e.operand.kind !== 'NumberLiteral')
		return undefined;
	const n = literalBound(e.operand);
	return n === undefined ? undefined : e.operator === '-' ? -n : n;
}

/** The bounds of a declared array: at most 60, each with the lower one not above the upper one. */
export function boundsError(
	bounds: readonly ArrayBound[],
	base: number,
): 'too-many-dimensions' | 'range-has-no-values' | undefined {
	if (bounds.length > MAX_DIMENSIONS) return 'too-many-dimensions';
	for (const b of bounds) {
		const lower = b.lower ? literalBound(b.lower) : base;
		const upper = literalBound(b.upper);
		if (lower !== undefined && upper !== undefined && lower > upper) return 'range-has-no-values';
	}
	return undefined;
}
