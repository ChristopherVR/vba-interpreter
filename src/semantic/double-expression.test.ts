import { expect, it } from 'vitest';
import { parseExpression, type Expression } from '../lang/index';
import { doubleExpression, scalarType, type BoundLookup } from './index';

const typed: BoundLookup = { binding: () => undefined, typeOf: () => scalarType('Double') };

it('keeps operands distinct from arithmetic nodes', () => {
	const plan = doubleExpression(typed, parseExpression('-(a+b) / c').expression);
	expect(plan).toMatchObject({
		kind: 'operation',
		operator: '/',
		left: { kind: 'negate', operand: { kind: 'operation', operator: '+' } },
		right: { kind: 'operand', expression: { kind: 'Name' } },
	});
	expect(doubleExpression(typed, parseExpression('a + b').expression)).toBeUndefined();
});

it('bounds even a deeply nested externally constructed expression', () => {
	const leaf = parseExpression('a').expression;
	let node = leaf;
	for (let i = 0; i < 10000; i++) node = { kind: 'Paren', expression: node, span: leaf.span };
	const expression: Expression = {
		...parseExpression('a+b').expression,
		kind: 'Binary',
		operator: '+',
		left: node,
		right: leaf,
	};
	expect(doubleExpression(typed, expression)).toBeUndefined();
});
