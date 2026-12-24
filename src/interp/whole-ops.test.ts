// The shortcuts for whole numbers and Booleans give what the runtime's operators give.
import { describe, expect, it } from 'vitest';
import type { BinaryOperator } from '../lang/index';
import { vBool, vByte, vDbl, vInt, vLng, vStr, EMPTY, NULL, type Value } from '../runtime/index';
import { createSession } from '../runtime/index';
import { fullOperator } from './ops';
import { withWhole } from './whole-ops';

const INTEGERS = [0, 1, -1, 2, 7, -7, 181, 182, 32766, 32767, -32767, -32768];
const LONGS = [
	...INTEGERS,
	32768,
	-32769,
	46340,
	46341,
	2147483646,
	2147483647,
	-2147483647,
	-2147483648,
];
const VALUES: readonly Value[] = [
	...INTEGERS.map(vInt),
	...LONGS.map(vLng),
	vBool(true),
	vBool(false),
	vByte(3),
	vDbl(2.5),
	vStr('7'),
	EMPTY,
	NULL,
];
const OPERATORS: readonly BinaryOperator[] = [
	'+',
	'-',
	'*',
	'\\',
	'Mod',
	'=',
	'<>',
	'<',
	'>',
	'<=',
	'>=',
	'And',
	'Or',
];
const session = createSession();

function outcome(run: () => Value): unknown {
	try {
		const { vt, v } = run() as { vt: number; v?: unknown };
		return [vt, Object.is(v, -0) ? '-0' : v];
	} catch (e) {
		return `error ${(e as { number?: number }).number}`;
	}
}

describe('whole number operators', () => {
	for (const op of OPERATORS)
		for (const strict of [true, false])
			it(`${op} ${strict ? 'of declared types' : 'of Variants'}`, () => {
				const full = fullOperator(op, { strict, compareText: false, typed: true });
				const fast = withWhole(op, full);
				for (const a of VALUES)
					for (const b of VALUES) {
						const expected = outcome(() => full(a, b, session));
						expect([a, b, outcome(() => fast(a, b, session))]).toEqual([a, b, expected]);
					}
			});
});
