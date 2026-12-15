import { DEFAULT_VBA_LANG_LIMITS, type Expression } from '../lang/index';
import type { BoundLookup } from './operands';

/** A chain of typed arithmetic operations. Evaluate each operand through
 * the normal executor, once in the tree's left-to-right order. A procedure call or
 * storage read is a leaf even when its own expression also uses Double. */
export type DoublePlan =
	| { readonly kind: 'operand'; readonly expression: Expression }
	| {
			readonly kind: 'intrinsic';
			readonly name: 'Abs' | 'Fix' | 'Int';
			readonly operand: DoublePlan;
	  }
	| { readonly kind: 'negate'; readonly operand: DoublePlan }
	| {
			readonly kind: 'operation';
			readonly operator: '+' | '-' | '*' | '/';
			readonly left: DoublePlan;
			readonly right: DoublePlan;
	  };

interface Part {
	readonly plan: DoublePlan;
	readonly type: 'double' | 'integer' | 'single';
	readonly steps: number;
}

function leaf(model: BoundLookup, e: Expression): Part | undefined {
	const binding = model.binding(e);
	const type =
		binding?.kind === 'const' && !binding.symbol.type
			? model.typeOf(binding.symbol.value)
			: model.typeOf(e);
	if (type.kind !== 'scalar') return undefined;
	const plan: DoublePlan = { kind: 'operand', expression: e };
	switch (type.name) {
		case 'Double':
			return { plan, type: 'double', steps: 0 };
		case 'Single':
			return { plan, type: 'single', steps: 0 };
		case 'Byte':
		case 'Integer':
		case 'Long':
			return { plan, type: 'integer', steps: 0 };
		default:
			return undefined;
	}
}

/**
 * Plan connected +, -, * and / operations whose intermediate results are
 * Double. Variant operands break the chain. Other typed operations, including
 * integer arithmetic with its own overflow checks, run as ordinary operands.
 * A single operation has no intermediate result to preserve.
 */
export function doubleExpression(
	model: BoundLookup,
	expression: Expression,
): DoublePlan | undefined {
	if (expression.kind !== 'Binary' && expression.kind !== 'CallOrIndex') return undefined;
	let remaining = DEFAULT_VBA_LANG_LIMITS.maxTokens;
	function visit(e: Expression, depth: number): Part | undefined {
		if (depth > DEFAULT_VBA_LANG_LIMITS.maxNestingDepth || --remaining < 0) return undefined;
		if (e.kind === 'Paren') return visit(e.expression, depth + 1);
		if (e.kind === 'Unary' && (e.operator === '+' || e.operator === '-')) {
			const arg = visit(e.operand, depth + 1);
			if (!arg) return undefined;
			if (!arg.steps) return leaf(model, e);
			return e.operator === '+' ? arg : { ...arg, plan: { kind: 'negate', operand: arg.plan } };
		}
		// A qualified VBA.Int, VBA.Fix or VBA.Abs is a library call with
		// a rounded argument. The corresponding bare intrinsic is inlined.
		if (
			e.kind === 'CallOrIndex' &&
			e.target.kind === 'Name' &&
			e.args.length === 1 &&
			e.args[0]?.value &&
			!e.args[0].name
		) {
			const callee = model.binding(e.target);
			const name = callee?.kind === 'libraryFunction' ? callee.entry.name : undefined;
			if (name === 'Abs' || name === 'Int' || name === 'Fix') {
				const arg = visit(e.args[0].value, depth + 1);
				if (arg?.type !== 'double') return undefined;
				return {
					type: 'double',
					steps: arg.steps + 1,
					plan: { kind: 'intrinsic', name, operand: arg.plan },
				};
			}
		}
		if (e.kind !== 'Binary') return leaf(model, e);
		const op = e.operator;
		if (op !== '+' && op !== '-' && op !== '*' && op !== '/') return leaf(model, e);
		const a = visit(e.left, depth + 1);
		if (!a) return undefined;
		const b = visit(e.right, depth + 1);
		if (!b) return undefined;
		if (
			a.type !== 'double' &&
			b.type !== 'double' &&
			!(op === '/' && a.type === 'integer' && b.type === 'integer')
		)
			return leaf(model, e);
		return {
			type: 'double',
			steps: a.steps + b.steps + 1,
			plan: { kind: 'operation', operator: op, left: a.plan, right: b.plan },
		};
	}
	const part = visit(expression, 0);
	return part && part.steps >= 2 ? part.plan : undefined;
}
