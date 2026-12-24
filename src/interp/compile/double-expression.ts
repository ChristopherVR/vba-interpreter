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
import { isInert } from './deferred';
import { callsCode } from './held';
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
			if (planWaits(x, plan))
				return (f) =>
					andThen(right(f), (b) => andThen(left(f), (a) => extendedDouble(a, plan.operator, b)));
			return (f) =>
				andThen(left(f), (a) => andThen(right(f), (b) => extendedDouble(a, plan.operator, b)));
		}
	}
}

/** The expressions a plan reads. */
function sourcesOf(plan: DoublePlan): Expression[] {
	if (plan.kind === 'operand') return [plan.expression];
	if (plan.kind === 'operation') return [...sourcesOf(plan.left), ...sourcesOf(plan.right)];
	return sourcesOf(plan.operand);
}

/** The rule of `leftWaits` for an operation of a plan, except in Currency. */
function planWaits(x: Compiler, plan: Extract<DoublePlan, { kind: 'operation' }>): boolean {
	const { ctx } = x;
	const left = sourcesOf(plan.left);
	const right = sourcesOf(plan.right);
	if (ctx.module.basic || !callsCode(ctx, right, undefined)) return false;
	const types = [...left, ...right].map((e) => ctx.typeOf(e));
	const currency = types.some((t) => t.kind === 'scalar' && t.name === 'Currency');
	if (currency && plan.operator !== '/') return false;
	return left.every((e) => isInert(ctx, e)) && types.every((t) => t.kind === 'scalar');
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
