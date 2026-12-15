import { expect, it } from 'vitest';
import {
	doubleOperand,
	finishCurrency,
	vCur,
	extendedDouble,
	finishDouble,
	intrinsicDouble,
	negateDouble,
	type DoubleIntermediate,
} from './index';

it('rounds only at a Double store and retains the sign of zero', () => {
	const large = 2 ** 53;
	const widened = extendedDouble(large, '+', 1);
	expect(finishDouble(widened)).toBe(large);
	expect(finishDouble(extendedDouble(widened, '-', large))).toBe(1);
	expect(finishDouble(extendedDouble(negateDouble(widened), '+', large))).toBe(-1);
	expect(finishDouble(negateDouble(extendedDouble(large, '-', large)))).toBe(-0);
	expect(finishDouble(intrinsicDouble('Fix', extendedDouble(-1, '/', 2)))).toBe(-0);
});

it('rounds subnormal results at the correct scale', () => {
	const tiny = Number.MIN_VALUE;
	const half = extendedDouble(tiny, '/', 2);
	expect(finishDouble(half)).toBe(0);
	expect(finishDouble(extendedDouble(half, '+', tiny))).toBe(2 * tiny);
	expect(finishDouble(extendedDouble(half, '*', 2))).toBe(tiny);
	let x: DoubleIntermediate = 1;
	for (let i = 0; i < 16; i++) x = extendedDouble(x, '*', 2 ** -1022);
	const last = extendedDouble(x, '*', 2 ** -93);
	expect(finishDouble(extendedDouble(last, '/', last))).toBe(1);
	const below = extendedDouble(last, '/', 2);
	expect(() => extendedDouble(1, '/', below)).toThrow(expect.objectContaining({ number: 11 }));
});

it('refuses invalid intermediate representations before shifting', () => {
	for (const value of [
		Number.POSITIVE_INFINITY,
		NaN,
		{ m: 1n, e: -1e9 },
		{ m: 1n, e: 1e9 },
		{ m: 1n << 65n, e: 0 },
	]) {
		expect(() => extendedDouble(value, '*', 1)).toThrow(expect.objectContaining({ number: 6 }));
	}
});

it('checks Currency bounds before widening or storing an intermediate', () => {
	const units = 9007199254740995n;
	expect(finishCurrency(doubleOperand(vCur(units)))).toEqual(vCur(units));
	expect(finishCurrency(Number.MIN_VALUE)).toEqual(vCur(0n));
	expect(() => doubleOperand(vCur(1n << 70n))).toThrow(expect.objectContaining({ number: 6 }));
	expect(() => finishCurrency({ m: 1n, e: 1e9 })).toThrow(expect.objectContaining({ number: 6 }));
	expect(() => finishCurrency(Number.MAX_VALUE)).toThrow(expect.objectContaining({ number: 6 }));
});
