// Which operands count as declared (typed) for comparisons ([MS-VBAL] 5.6.9.8.1): a variable,
// parameter or function result declared with a type other than Variant. Literals and constants do
// not: Excel compares `v < "9a"` (v holding 9) as a number against a string, without converting.
// A Boolean literal does count: `"True" = True` converts the string and is True in Excel.
import type { Expression } from '../../lang/index';
import { isVariant } from '../../semantic/index';
import type { CompileContext } from './context';

export function isTypedOperand(ctx: CompileContext, e: Expression): boolean {
	switch (e.kind) {
		case 'NumberLiteral':
		case 'StringLiteral':
		case 'DateLiteral':
		case 'EmptyLiteral':
		case 'NullLiteral':
		case 'NothingLiteral':
			return false;
		case 'Paren':
			return isTypedOperand(ctx, e.expression);
		case 'Unary':
			return isTypedOperand(ctx, e.operand);
		case 'Name': {
			const k = ctx.binding(e)?.kind;
			if (k === 'const' || k === 'enumMember' || k === 'libraryConstant') return false;
			return !isVariant(ctx.typeOf(e));
		}
		default:
			return !isVariant(ctx.typeOf(e));
	}
}
