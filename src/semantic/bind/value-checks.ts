// Type mismatches the declarations alone decide ([MS-VBAL] 5.4.3.8, 5.5.1.2): records of different
// types, a LongLong stored in a smaller integer, arrays and records passed to a parameter of
// another kind, and `Nothing` or `AddressOf` where a value is needed.
import type { AssignmentStatement, Expression } from '../../lang/index';
import type { LibraryFunction } from '../library/index';
import type { CallSite } from '../bindings';
import { builtInMembers } from '../library/members';
import type { ParamSymbol } from '../symbols';
import type { StaticType } from '../types';
import { isParamArray, isStorage } from './array-checks';
import type { BindContext } from './context';

const SMALLER_INTEGERS = new Set(['Byte', 'Integer', 'Long']);
const COMPARISONS = new Set(['=', '<>', '<', '>', '<=', '>=', 'Like', 'Is']);

/** A Byte array and a String convert to each other. */
const isBytes = (t: StaticType | undefined): boolean =>
	t?.kind === 'array' && t.element.kind === 'scalar' && t.element.name === 'Byte';

/** `Not a` of an array reads an address as a LongLong here; no declaration says so. */
function readsArrayAddress(ctx: BindContext, e: Expression): boolean {
	switch (e.kind) {
		case 'Paren':
			return readsArrayAddress(ctx, e.expression);
		case 'Unary':
			return ctx.table.types.get(e.operand)?.kind === 'array' || readsArrayAddress(ctx, e.operand);
		case 'Binary':
			return readsArrayAddress(ctx, e.left) || readsArrayAddress(ctx, e.right);
		default:
			return false;
	}
}

/** A LongLong (or, in 64-bit code, a LongPtr) given to a Byte, Integer or Long. */
function narrowsLongLong(
	ctx: BindContext,
	to: StaticType,
	e: Expression,
	from: StaticType,
): boolean {
	if (to.kind !== 'scalar' || from.kind !== 'scalar' || !SMALLER_INTEGERS.has(to.name))
		return false;
	if (from.name !== 'LongLong' && (from.name !== 'LongPtr' || !ctx.types.pointers64)) return false;
	return !readsArrayAddress(ctx, e);
}

/** `x = Nothing`, `x = AddressOf F`: true when the value cannot be assigned at all. */
export function checkAssignedValue(ctx: BindContext, s: AssignmentStatement): boolean {
	const { value } = s;
	if (value.kind === 'AddressOf') ctx.report('invalid-use-of-addressof', value.span);
	else if (value.kind === 'NothingLiteral' && s.assignment === 'Let')
		ctx.report('invalid-use-of-object', value.span);
	else return false;
	return true;
}

/** `target = value` for storage of a declared type: true when the types can never match. */
export function mismatchedAssignment(
	ctx: BindContext,
	target: StaticType,
	e: Expression,
	value: StaticType,
): boolean {
	if (target.kind === 'udt')
		return value.kind === 'udt'
			? value.udt !== target.udt
			: value.kind === 'scalar' || value.kind === 'array';
	if (target.kind !== 'scalar') return false;
	if (value.kind === 'array') return !(isBytes(value) && target.name === 'String');
	return value.kind === 'udt' || narrowsLongLong(ctx, target, e, value);
}

/** A variable of a class passed ByRef to a parameter of a class it has nothing to do with. */
function reportOtherClass(
	ctx: BindContext,
	to: StaticType,
	from: StaticType,
	e: Expression,
): boolean {
	if (to.kind !== 'object' || from.kind !== 'object') return false;
	const [wanted, given] = [builtInMembers(to), builtInMembers(from)];
	if (wanted && given && wanted !== given) {
		ctx.report('byref-argument-type-mismatch', e.span);
		return true;
	}
	if (!to.classModule || !from.classModule || to.classModule === from.classModule) return false;
	const { project } = ctx.scope;
	const [a, b] = [project.module(to.classModule), project.module(from.classModule)];
	// Through an interface the object may still be the right one: that is a matter of run time.
	if (!a || !b || project.isImplemented(a) || project.isImplemented(b)) return false;
	ctx.report('byref-argument-type-mismatch', e.span);
	return true;
}

/**
 * An argument whose declared type can never fit the parameter. Returns true when it was reported,
 * so that no second message follows.
 */
export function checkArgument(ctx: BindContext, p: ParamSymbol, e: Expression): boolean {
	if (ctx.module.basic) return false;
	const type = p.type;
	if (
		p.passing === 'ByRef' &&
		!p.paramArray &&
		(type.kind === 'variant' || type.kind === 'array') &&
		isParamArray(ctx, e)
	) {
		ctx.report('invalid-paramarray-use', e.span);
		return true;
	}
	const from = ctx.table.types.get(e);
	if (!from || from.kind === 'variant') return false;
	if (p.passing === 'ByRef' && type.kind === 'object' && isStorage(ctx.table.bindings.get(e)))
		return reportOtherClass(ctx, type, from, e);
	if (type.kind === 'object' && from.kind === 'scalar') {
		ctx.report('type-mismatch', e.span);
		return true;
	}
	if (type.kind === 'array' || type.kind === 'udt') {
		// An array of another element type is checked with the reference (`checkByRefType`).
		if (from.kind === 'array' && type.kind === 'array') return false;
		if (from.kind === 'udt' && type.kind === 'udt' && from.udt === type.udt) return false;
		// An object's default member may give what the parameter takes.
		if (from.kind === 'object') return false;
		ctx.report('array-or-record-expected', e.span);
		return true;
	}
	if (type.kind !== 'scalar') return false;
	if (isBytes(from) && type.name === 'String') return false;
	if (p.passing === 'ByVal' && (from.kind === 'array' || from.kind === 'udt')) {
		ctx.report('type-mismatch', e.span);
		return true;
	}
	const narrows = narrowsLongLong(ctx, type, e, from);
	if (p.passing === 'ByVal' && narrows) ctx.report('type-mismatch', e.span);
	return p.passing === 'ByVal' && narrows;
}

/** The operands of an operator: no `Nothing`, no `AddressOf`, no whole array or record. */
export function checkOperands(ctx: BindContext, op: string, operands: readonly Expression[]): void {
	if (ctx.module.basic || op === 'Is') return;
	for (const e of operands) {
		if (e.kind === 'NothingLiteral') ctx.report('invalid-use-of-object', e.span);
		else if (e.kind === 'AddressOf') ctx.report('invalid-use-of-addressof', e.span);
		else if (!COMPARISONS.has(op)) {
			const type = ctx.table.types.get(e);
			if (type?.kind === 'udt' || (type?.kind === 'array' && !isBytes(type)))
				ctx.report('type-mismatch', e.span);
		}
	}
}

/** Whether an expression is a literal number or arithmetic on numbers, which `Len` does not take. */
function isNumberExpression(ctx: BindContext, e: Expression): boolean {
	switch (e.kind) {
		case 'NumberLiteral':
			return true;
		case 'Paren':
			return isNumberExpression(ctx, e.expression);
		case 'Unary':
			return e.operator !== 'Not' && isNumberExpression(ctx, e.operand);
		case 'Binary': {
			if (e.operator === '&' || COMPARISONS.has(e.operator)) return false;
			const type = ctx.table.types.get(e);
			return (
				type?.kind === 'scalar' &&
				type.name !== 'String' &&
				type.name !== 'Boolean' &&
				type.name !== 'Date'
			);
		}
		default:
			return false;
	}
}

/** `UBound(n)` of a single value and `Len(5)`. */
export function checkLibraryCall(ctx: BindContext, entry: LibraryFunction, site: CallSite): void {
	const e = site.params[0]?.expression;
	if (!e || ctx.module.basic) return;
	if (entry.name === 'LBound' || entry.name === 'UBound') {
		const kind = ctx.table.types.get(e)?.kind;
		const variable = isStorage(ctx.table.bindings.get(e));
		if (kind === 'scalar' || kind === 'udt' || (kind === 'object' && variable))
			ctx.report('expected-array', e.span);
	} else if (entry.name === 'Len' && isNumberExpression(ctx, e))
		ctx.report('variable-required', e.span);
}
