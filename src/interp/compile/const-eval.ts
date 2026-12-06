// Constant expressions ([MS-VBAL] 5.6.16.2): Const values, Enum values, array bounds, String * n
// lengths and Optional defaults. Each is evaluated once, synchronously, the first time it is used.
import type { Expression } from '../../lang/index';
import { VbaRuntimeError, scalar, toLng, type Value, type VbaLocale } from '../../runtime/index';

export class ConstEvaluator {
	private readonly memo = new Map<Expression, Value>();
	private readonly active = new Set<Expression>();

	constructor(
		/** Evaluates an expression in its module (compiled with the module-level context). */
		private readonly evaluate: (e: Expression) => Value | Promise<Value>,
		private readonly locale: VbaLocale,
	) {}

	value(e: Expression): Value {
		const known = this.memo.get(e);
		if (known) return known;
		if (this.active.has(e)) throw new VbaRuntimeError(5, 'Circular reference in a constant expression');
		this.active.add(e);
		try {
			const v = this.evaluate(e);
			if (v instanceof Promise) throw new VbaRuntimeError(5, 'Constant expression required');
			this.memo.set(e, v);
			return v;
		} finally {
			this.active.delete(e);
		}
	}

	/** A constant used as a count or bound: Let-coerced to Long. */
	number(e: Expression): number {
		return toLng(scalar(this.value(e)), this.locale);
	}
}
