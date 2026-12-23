// Facts about operands that every executor needs and that depend only on the bound model.
import type { Expression } from '../lang/index';
import type { Binding } from './bindings';
import { isVariant, type StaticType } from './types';

/** The two lookups the facts read (a `BoundProgram`). */
export interface BoundLookup {
	binding(node: Expression): Binding | undefined;
	typeOf(node: Expression): StaticType;
}

/**
 * Whether an operand counts as declared (typed) for comparisons ([MS-VBAL] 5.6.9.8.1): a variable,
 * parameter or function result declared with a type other than Variant. Literals and constants do
 * not: Excel compares `v < "9a"` (v holding 9) as a number against a string, without converting.
 * A Boolean literal does count: `"True" = True` converts the string and is True in Excel.
 */
export function isTypedOperand(model: BoundLookup, e: Expression): boolean {
	switch (e.kind) {
		case 'NumberLiteral':
		case 'StringLiteral':
		case 'DateLiteral':
		case 'EmptyLiteral':
		case 'NullLiteral':
		case 'NothingLiteral':
			return false;
		case 'Paren':
			return isTypedOperand(model, e.expression);
		case 'Unary':
			return isTypedOperand(model, e.operand);
		case 'Name':
		case 'MemberAccess': {
			const k = model.binding(e)?.kind;
			if (k === 'const' || k === 'enumMember' || k === 'libraryConstant') return false;
			return !isVariant(model.typeOf(e));
		}
		default:
			return !isVariant(model.typeOf(e));
	}
}

/** What a comparison knows of an operand before it runs. An object stands for its default value. */
function operandClass(
	model: BoundLookup,
	e: Expression,
): 'variant' | 'string' | 'literal' | 'typed' {
	switch (e.kind) {
		case 'NumberLiteral':
		case 'DateLiteral':
			return 'literal';
		case 'StringLiteral':
			return 'string';
		case 'BooleanLiteral':
			return 'typed';
		case 'EmptyLiteral':
		case 'NullLiteral':
		case 'NothingLiteral':
			return 'variant';
		case 'Paren':
			return operandClass(model, e.expression);
		case 'Unary':
			return operandClass(model, e.operand);
		default: {
			const type = model.typeOf(e);
			if (isVariant(type) || type.kind === 'object') return 'variant';
			if (type.kind === 'scalar' && type.vt === 8) return 'string';
			const k = model.binding(e)?.kind;
			return k === 'const' || k === 'enumMember' || k === 'libraryConstant' ? 'literal' : 'typed';
		}
	}
}

/**
 * How `left` and `right` compare when one turns out to hold a number and the other text
 * ([MS-VBAL] 5.6.9.5; the tables of the comparison operators in Microsoft's reference).
 */
export function comparisonTyping(
	model: BoundLookup,
	left: Expression,
	right: Expression,
): boolean | 'string' | 'literal' {
	const l = operandClass(model, left);
	const r = operandClass(model, right);
	if (l !== 'variant' && r !== 'variant') return true;
	const known = l === 'variant' ? r : l;
	return known === 'variant' ? false : known === 'typed' ? true : known;
}

/**
 * `Len(v)` / `LenB(v)` of a variable or parameter declared with a scalar type other than String:
 * the VT whose byte size the call returns instead of the length of the text ([MS-VBAL]
 * 6.1.2.11.1.15), else null.
 */
export function typedLengthVt(
	model: BoundLookup,
	name: string,
	argument: Expression | undefined,
): number | null {
	const lower = name.toLowerCase();
	if ((lower !== 'len' && lower !== 'lenb') || !argument || argument.kind !== 'Name') return null;
	const k = model.binding(argument)?.kind;
	if (k !== 'variable' && k !== 'param') return null;
	const t = model.typeOf(argument);
	return t.kind === 'scalar' && t.vt !== 8 ? t.vt : null;
}

/**
 * Whether a conversion's argument has a type known before it runs: a literal, a constant, or an
 * expression of a declared non-Variant type. Office raises 6 for an out-of-range value of such an
 * argument (`CDate(3000000)`), 13 for one held in a Variant.
 */
export function isStaticallyTyped(model: BoundLookup, e: Expression): boolean {
	switch (e.kind) {
		case 'NumberLiteral':
		case 'StringLiteral':
		case 'DateLiteral':
		case 'BooleanLiteral':
			return true;
		case 'Paren':
			return isStaticallyTyped(model, e.expression);
		case 'Unary':
			return isStaticallyTyped(model, e.operand);
		case 'Name': {
			const k = model.binding(e)?.kind;
			if (k === 'const' || k === 'enumMember' || k === 'libraryConstant') return true;
			return !isVariant(model.typeOf(e));
		}
		default:
			return !isVariant(model.typeOf(e));
	}
}
