import {
	extendedDouble,
	intrinsicDouble,
	negateDouble,
	finishDouble,
	toDbl,
	vDbl,
	type DoubleIntermediate,
} from '../../runtime/index';
import type { DoublePlan } from '../../semantic/index';
import { andThen } from '../async';
import type { Part } from './args';
import type { Compiler, Eval } from './types';

/** Evaluate one branch at a time so a failed operation stops before the
 * next operand and asynchronous function calls retain their order. */
function intermediate(x: Compiler, plan: DoublePlan): Part<DoubleIntermediate> {
	switch (plan.kind) {
		case 'operand': {
			const evaluate = x.scalar(plan.expression);
			return (f) => andThen(evaluate(f), (v) => toDbl(v, f.session));
		}
		case 'intrinsic': {
			const operand = intermediate(x, plan.operand);
			return (f) => andThen(operand(f), (value) => intrinsicDouble(plan.name, value));
		}
		case 'negate': {
			const operand = intermediate(x, plan.operand);
			return (f) => andThen(operand(f), negateDouble);
		}
		case 'operation': {
			const left = intermediate(x, plan.left);
			const right = intermediate(x, plan.right);
			return (f) =>
				andThen(left(f), (a) => andThen(right(f), (b) => extendedDouble(a, plan.operator, b)));
		}
	}
}

export function doubleValue(x: Compiler, plan: DoublePlan): Eval {
	const evaluate = intermediate(x, plan);
	return (f) => andThen(evaluate(f), (value) => vDbl(finishDouble(value)));
}
