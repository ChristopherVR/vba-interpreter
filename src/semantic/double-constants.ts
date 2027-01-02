import { DEFAULT_VBA_LANG_LIMITS, type Expression } from '../lang/index';
import { calculate, narrow, widen, type Extended } from '../numeric/extended';

interface NumericConstant {
	readonly double: boolean;
	readonly value: Extended;
}

/**
 * Constant folding shared by executors. Use one instance per compilation. Variables,
 * function calls and integer operations that might raise overflow stay at runtime.
 */
export class DoubleConstants {
	private readonly cache = new WeakMap<Expression, NumericConstant | null>();

	/** A Double expression's value, or undefined to emit normal operator calls. */
	fold(e: Expression): number | undefined {
		const result = this.lookup(e, 0);
		return result?.double ? narrow(result.value) : undefined;
	}

	private lookup(e: Expression, depth: number): NumericConstant | null {
		const cached = this.cache.get(e);
		if (cached !== undefined) return cached;
		if (depth > DEFAULT_VBA_LANG_LIMITS.maxNestingDepth) return null;
		const value = this.compute(e, depth + 1);
		this.cache.set(e, value);
		return value;
	}

	private compute(e: Expression, depth: number): NumericConstant | null {
		switch (e.kind) {
			case 'NumberLiteral':
				if (e.literalType !== 'Double' && e.literalType !== 'Integer' && e.literalType !== 'Long')
					return null;
				if (!Number.isFinite(e.value)) return null;
				return { double: e.literalType === 'Double', value: widen(e.value) };
			case 'Paren':
				return this.lookup(e.expression, depth);
			case 'Unary': {
				const operand = this.lookup(e.operand, depth);
				if (!operand?.double) return null;
				if (e.operator === '+') return operand;
				if (e.operator !== '-') return null;
				const { m, e: exponent } = operand.value;
				if (m === 0n) return null;
				return { double: true, value: { m: -m, e: exponent } };
			}
			case 'Binary': {
				const op = e.operator;
				if (op !== '+' && op !== '-' && op !== '*' && op !== '/') return null;
				const a = this.lookup(e.left, depth);
				if (!a) return null;
				const b = this.lookup(e.right, depth);
				if (!b || (op !== '/' && !a.double && !b.double)) return null;
				const value = calculate(op, a.value, b.value);
				if (!value || value.e < -1138 || !Number.isFinite(narrow(value))) return null;
				// (A zero may be a negative one, `-0.3 * 0`, which a mantissa does not tell.)
				if (value.m === 0n && op !== '+' && op !== '-') return null;
				return { double: true, value };
			}
			default:
				return null;
		}
	}
}
