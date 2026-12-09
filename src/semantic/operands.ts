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
