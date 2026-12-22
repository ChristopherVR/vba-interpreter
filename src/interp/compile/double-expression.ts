import {
	extendedDouble,
	doubleOperand,
	finishCurrency,
	intrinsicDouble,
	negateDouble,
	finishDouble,
	toDbl,
	vDbl,
	type DoubleIntermediate,
} from '../../runtime/index';
import type { Expression } from '../../lang/index';
import { currencyExpression, type DoublePlan, type StaticType } from '../../semantic/index';
import { andThen } from '../async';
import type { Part } from './collect';
import type { Compiler, Eval } from './types';

/** Evaluate one branch at a time so a failed operation stops before the
 * next operand and asynchronous function calls retain their order. */
function intermediate(x: Compiler, plan: DoublePlan): Part<DoubleIntermediate> {
	switch (plan.kind) {
		case 'operand': {
			const evaluate = x.scalar(plan.expression);
			return (f) =>
				andThen(evaluate(f), (v) =>
					plan.currency ? doubleOperand(v, f.session) : toDbl(v, f.session),
				);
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

export function currencyValue(x: Compiler, plan: DoublePlan): Eval {
	const evaluate = intermediate(x, plan);
	return (f) => andThen(evaluate(f), finishCurrency);
}

export function asCurrency(x: Compiler, e: Expression, destination?: StaticType): Eval | undefined {
	if (destination?.kind !== 'scalar' || destination.name !== 'Currency') return undefined;
	const plan = currencyExpression(x.ctx.program, e);
	return plan && currencyValue(x, plan);
}
