import { describe, expect, it } from 'vitest';
import { parseExpression, type Expression } from '../lang/index';
import { DoubleConstants } from './double-constants';
import { narrow, widen } from '../numeric/extended';

function fold(text: string) {
	const { expression, diagnostics } = parseExpression(text);
	expect(diagnostics).toEqual([]);
	return new DoubleConstants().fold(expression);
}

describe('Double constant folding', () => {
	it('bounds the walk even for trees supplied outside the parser', () => {
		let tree: Expression = parseExpression('1#').expression;
		for (let i = 0; i < 10_000; i++) tree = { kind: 'Paren', expression: tree, span: tree.span };
		expect(new DoubleConstants().fold(tree)).toBeUndefined();
	});

	it.each([0, 1, -0.1, Number.MIN_VALUE, -(2 ** -1022), Number.MAX_VALUE])(
		'round trips the Double %s',
		(value) => expect(narrow(widen(value))).toBe(value),
	);

	it.each([
		['(18446744073709551616# + 3#) - 18446744073709551616#', 4],
		['(1# + 1E-100) - 1#', 0],
		['(1# - 1E-100) - 1#', 0],
		['-(0.5 / 86400 + 10 / 86400)', -10.5 / 86400],
		['(1# / 3#) * 3#', 1],
		['(2# / 3#) / (-4# / 3#)', -0.5],
		['(1# - 1#) + 1#', 1],
	])('keeps precision between operations in %s', (text, expected) => {
		expect(fold(text)).toBe(expected);
	});

	it.each([
		'1# / 0',
		'x + 1#',
		'1# * 1!',
		'32767 + 1',
		'1# + 2@',
		'CDbl(1) + 2#',
		'1# ^ 2#',
		'(1# - 1#) * 1#',
		'-0.3 * 0',
		'-0#',
	])('defers %s to the executor', (text) => expect(fold(text)).toBeUndefined());
});
