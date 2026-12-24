// The operands of operators: an object's default member is read for its value, and what a Variant
// that holds an object does is not what a variable declared as one does (conformance case
// operand_order).
import type { BinaryExpression, Expression } from '../../lang/index';
import { VbaRuntimeError, type Value, type VbaSession } from '../../runtime/index';
import { andThen, type MaybeValue } from '../async';
import type { Frame } from '../frame';
import { whileHeld } from '../holding';
import { scalarOf } from '../ops';
import type { RunContext } from '../run-context';
import { leftWaits } from './deferred';
import { mayDrop } from './held';
import type { Compiler, Eval } from './types';
import { ownScalar } from './variables';

/** The simple value of an operand: an object's default member (`Is` keeps the object). */
export function operand(ev: Eval): Eval {
	return (f) => {
		const v = ev(f);
		if (v instanceof Promise) return v.then((x) => (x.vt === 9 ? scalarOf(x, f.run) : x));
		return v.vt === 9 ? scalarOf(v, f.run) : v;
	};
}

/** Whether `e` never gives an object: a literal, a variable of a scalar type, or an operation. */
export function isSimple(x: Compiler, e: Expression): boolean {
	switch (e.kind) {
		case 'NumberLiteral':
		case 'StringLiteral':
		case 'Binary':
			return true;
		case 'Paren':
			return isSimple(x, e.expression);
		case 'Name': {
			const b = x.ctx.binding(e);
			return (
				(b?.kind === 'variable' || b?.kind === 'param' || b?.kind === 'result') &&
				ownScalar(b.symbol) !== null
			);
		}
		default:
			return false;
	}
}

/** Operators for which a Variant that holds Nothing is no number (13); `=` and `&` raise 91. */
const NEEDS_NUMBER: ReadonlySet<string> = new Set(
	'+ - * / \\ ^ Mod Not And Or Xor Eqv Imp'.split(' '),
);

/** The simple value of a Variant operand of `operator`. */
export function variantOperand(v: Value, operator: string, run: RunContext): MaybeValue {
	if (v.vt === 9 && v.v === null && NEEDS_NUMBER.has(operator)) throw new VbaRuntimeError(13);
	return scalarOf(v, run);
}

/**
 * A binary operation on a Variant: the default member of an object in one is read only once both
 * operands are evaluated, while a variable declared as an object is read where it stands.
 */
export function variantOperation(
	x: Compiler,
	e: BinaryExpression,
	left: Eval,
	right: Eval,
	op: (a: Value, b: Value, s: VbaSession) => Value,
): Eval {
	const drops = mayDrop(x.ctx, [e.right], undefined);
	const finish = (f: Frame, a: Value, b: Value): MaybeValue => {
		if (a.vt !== 9 && b.vt !== 9) return op(a, b, f.session);
		return whileHeld(b, () =>
			andThen(variantOperand(a, e.operator, f.run), (av) =>
				andThen(variantOperand(b, e.operator, f.run), (bv) => op(av, bv, f.session)),
			),
		);
	};
	const from = (f: Frame, a: Value): MaybeValue => {
		if (a.vt === 9 && drops) return whileHeld(a, () => andThen(right(f), (b) => finish(f, a, b)));
		const b = right(f);
		return b instanceof Promise ? b.then((bv) => finish(f, a, bv)) : finish(f, a, b);
	};
	if (leftWaits(x.ctx, e))
		return (f) =>
			andThen(right(f), (b) => whileHeld(b, () => andThen(left(f), (a) => finish(f, a, b))));
	return (f) => {
		const a = left(f);
		return a instanceof Promise ? a.then((av) => from(f, av)) : from(f, a);
	};
}
