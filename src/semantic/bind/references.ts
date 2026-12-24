// Procedure argument aliasing ([MS-VBAL] 5.3.1.11). Bind storage rather than
// treating every dotted expression as a property access.
import type { Expression } from '../../lang/index';
import type { ArgumentPassing, BoundArgument } from '../bindings';
import type { ParamSymbol } from '../symbols';
import type { StaticType } from '../types';
import { isStorage } from './array-checks';
import { checkVariantValue } from './checks';
import type { ExpressionBinder } from './expressions';
import { checkArgument } from './value-checks';

/** The passing form of one argument, marking a variable passed ByRef. */
export function bindArgument(
	binder: ExpressionBinder,
	p: ParamSymbol,
	e: Expression | null,
): BoundArgument | null {
	if (!e) return null;
	// An object passed to a Variant or Object parameter stays an object; a typed parameter reads
	// its default member.
	if (p.type.kind === 'variant') checkVariantValue(binder.ctx, e, binder.objectValue(e));
	else if (p.type.kind === 'object') binder.objectValue(e);
	else binder.value(e);
	const refused = checkArgument(binder.ctx, p, e);
	let passing: ArgumentPassing = 'value';
	if (p.passing === 'ByRef') {
		passing = isReference(binder, e) ? 'ref' : 'temp';
	}
	if (passing === 'ref') {
		e = referenceTarget(binder, e);
		binder.markWrite(e, 'byref');
		if (!refused) checkByRefType(binder, p, e);
	}
	return { expression: e, passing };
}

/** A declared array passed with an empty subscript list still names its
 * storage. Parentheses around the argument itself are a separate Paren node. */
export function referenceTarget(binder: ExpressionBinder, e: Expression): Expression {
	return e.kind === 'CallOrIndex' &&
		!e.args.length &&
		binder.ctx.table.types.get(e.target)?.kind === 'array'
		? e.target
		: e;
}

/** True when an argument names storage the callee can write through: a variable, element or field. */
export function isReference(binder: ExpressionBinder, e: Expression): boolean {
	const t = binder.ctx.table;
	const b = t.bindings.get(e);
	switch (e.kind) {
		case 'Name':
			return (
				b?.kind === 'variable' ||
				b?.kind === 'param' ||
				b?.kind === 'implicit' ||
				b?.kind === 'result' ||
				(b?.kind === 'dynamic' && b.fallback !== null)
			);
		case 'CallOrIndex': {
			const inv = t.invocations.get(e);
			return (inv?.kind === 'index' || inv?.kind === 'dynamic') && isReference(binder, e.target);
		}
		case 'MemberAccess':
			if (b?.kind === 'variable' && b.symbol.scope === 'module') return true;
			return b?.kind === 'udtField' && (e.object === null || isReference(binder, e.object));
		default:
			return false;
	}
}

/** Reports a variable passed by reference whose declared type is not the parameter's. */
export function checkByRefType(
	binder: ExpressionBinder,
	p: Pick<ParamSymbol, 'type'>,
	e: Expression,
): void {
	if (p.type.kind === 'variant') return;
	const table = binder.ctx.table;
	const target =
		e.kind === 'CallOrIndex' && table.invocations.get(e)?.kind === 'index' ? e.target : e;
	if (target.kind === 'CallOrIndex') return checkVariantElement(binder, target);
	if (target.kind !== 'Name' && target.kind !== 'MemberAccess') return;
	const b = table.bindings.get(target);
	if (!isStorage(b)) return;
	const actual = table.types.get(e);
	if (!actual || !mismatchedReference(p.type, actual)) return;
	const name = target.kind === 'Name' ? target.name : target.member;
	binder.ctx.report('byref-argument-type-mismatch', name.span, name.name);
}

/** `v(0)` of a Variant is a Variant, which no parameter of another type takes by reference. */
function checkVariantElement(binder: ExpressionBinder, e: Expression): void {
	const { table } = binder.ctx;
	if (e.kind !== 'CallOrIndex' || table.invocations.get(e)?.kind !== 'dynamic') return;
	const { target } = e;
	if (target.kind !== 'Name' && target.kind !== 'MemberAccess') return;
	if (!isStorage(table.bindings.get(target))) return;
	const name = target.kind === 'Name' ? target.name : target.member;
	binder.ctx.report('byref-argument-type-mismatch', name.span, name.name);
}

function mismatchedReference(expected: StaticType, actual: StaticType): boolean {
	if (expected.kind === 'scalar') return actual.kind !== 'scalar' || actual.vt !== expected.vt;
	if (expected.kind === 'udt') return actual.kind !== 'udt' || actual.udt !== expected.udt;
	if (expected.kind === 'array') {
		if (actual.kind !== 'array') return actual.kind !== 'variant';
		return (
			expected.element.kind !== actual.element.kind ||
			mismatchedReference(expected.element, actual.element)
		);
	}
	// Microsoft's page on this error: an argument passed ByRef "must have the precise data type
	// expected", so a Variant is refused even when it holds an object. Which class an object
	// variable must have is checked where the types are compared (checkArgument).
	if (expected.kind === 'object') return actual.kind !== 'object';
	return false;
}
