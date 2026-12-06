import { describe, expect, it } from 'vitest';
import { VbaRuntimeError } from './errors';
import { abs, cos, fix, int, log, round, roundDouble, sgn, sqr } from './math';
import { NULL, vCur, vDbl, vDec, vInt, vLng, vSng, vStr, type Value } from './value';

const code = (f: () => unknown): number | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};

describe('result types', () => {
	it('keeps the argument type in Abs, Fix, Int and Round', () => {
		expect(abs(vInt(-3))).toEqual(vInt(3));
		expect(fix(vSng(-2.5))).toEqual(vSng(-2));
		expect(int(vCur(-27_500n))).toEqual(vCur(-30_000n));
		expect(int(vDec(-2_000_001n, 6))).toEqual(vDec(-3n, 0));
		expect(round(vCur(26_750n), vInt(2))).toEqual(vCur(26_800n));
		expect(fix(vStr('-2.5'))).toEqual(vDbl(-2));
		expect(sgn(vDbl(-0.1))).toEqual(vInt(-1));
	});
	it('propagates Null where VBA does and refuses it elsewhere', () => {
		expect(abs(NULL)).toBe(NULL);
		expect(fix(NULL)).toBe(NULL);
		expect(code(() => sqr(NULL))).toBe(94);
		expect(code(() => sgn(NULL))).toBe(94);
	});
});

describe('errors', () => {
	it('overflows Abs of the smallest Integer and Long', () => {
		expect(code(() => abs(vInt(-32_768)))).toBe(6);
		expect(code(() => abs(vLng(-2_147_483_648)))).toBe(6);
	});
	it('refuses invalid arguments with error 5', () => {
		expect(code(() => log(vInt(0)))).toBe(5);
		expect(code(() => sqr(vInt(-1)))).toBe(5);
		expect(code(() => cos(vDbl(2 ** 63)))).toBe(5);
		expect(code(() => round(vDbl(1.5), vInt(-1)))).toBe(5);
		expect(code(() => round(vDbl(1.5), vInt(23)))).toBe(5);
		expect(round(vCur(15_000n), vInt(23))).toEqual(vCur(15_000n));
	});
});

describe('roundDouble', () => {
	it('rounds half to even on the binary value', () => {
		const cases: [number, number, number][] = [
			[2.5, 0, 2],
			[3.5, 0, 4],
			[-2.5, 0, -2],
			[0.125, 2, 0.12],
		];
		for (const [x, d, want] of cases) expect(roundDouble(x, d)).toBe(want);
	});
	it('leaves values too large to scale untouched', () => {
		expect(roundDouble(1e300, 5)).toBe(1e300);
	});
});

const v = (x: Value): number => (x as { v: number }).v;
describe('Fix and Int on fractions', () => {
	it('truncate and floor', () => {
		expect(v(fix(vDbl(-2.7)))).toBe(-2);
		expect(v(int(vDbl(-2.7)))).toBe(-3);
	});
});
