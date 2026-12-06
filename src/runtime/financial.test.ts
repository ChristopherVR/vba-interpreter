import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { VbaRuntimeError } from './errors';
import { ddb, fv, ipmt, nper, pmt, ppmt, pv, sln, syd } from './financial';
import { irr, mirr, npv, rate } from './financial-iter';
import { VT, vArr, vDbl, vStr, type Value } from './value';

const n = vDbl;
const num = (v: Value): number => (v as { v: number }).v;
const code = (f: () => unknown): number | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};
function flows(xs: readonly number[]): Value {
	const a = new VbaArray(VT.Double, [{ lo: 0, hi: xs.length - 1 }]);
	xs.forEach((x, i) => a.set([i], n(x)));
	return vArr(a);
}

describe('annuities', () => {
	it('agree with each other', () => {
		const r = n(0.01);
		const p = pmt(r, n(36), n(10_000));
		expect(num(pv(r, n(36), p))).toBeCloseTo(10_000, 8);
		expect(num(fv(r, n(36), p, n(10_000)))).toBeCloseTo(0, 8);
		expect(num(nper(r, p, n(10_000)))).toBeCloseTo(36, 10);
		expect(num(ipmt(r, n(5), n(36), n(10_000))) + num(ppmt(r, n(5), n(36), n(10_000)))).toBeCloseTo(
			num(p),
			10,
		);
		expect(num(rate(n(36), p, n(10_000)))).toBeCloseTo(0.01, 10);
	});
	it('map overflow to 6 and division by zero to 11', () => {
		expect(code(() => fv(n(10), n(400), n(-1)))).toBe(6);
		expect(code(() => pv(n(-1), n(10), n(-100)))).toBe(11);
		expect(code(() => pmt(n(0.05), n(0), n(1000)))).toBe(5);
		expect(code(() => nper(n(0.05), n(0), n(0), n(-1000)))).toBe(5);
		expect(code(() => ipmt(n(0.05), n(0), n(10), n(1000)))).toBe(5);
	});
});

describe('cash flows', () => {
	it('find the rate that zeroes the NPV', () => {
		const cf = flows([-1000, 300, 400, 500]);
		const r = num(irr(cf));
		expect(num(npv(n(r), cf)) * (1 + r)).toBeCloseTo(0, 6);
		expect(num(mirr(cf, n(0.1), n(0.1)))).toBeGreaterThan(0);
	});
	it('refuses flows without a sign change, scalars and two dimensions', () => {
		expect(code(() => irr(flows([1, 2])))).toBe(5);
		expect(code(() => npv(n(0.1), n(5)))).toBe(13);
		const a = new VbaArray(VT.Double, [
			{ lo: 0, hi: 1 },
			{ lo: 0, hi: 1 },
		]);
		expect(code(() => npv(n(0.1), vArr(a)))).toBe(5);
	});
	it('gives up on a rate with no root it can reach', () => {
		expect(code(() => rate(n(10), n(-100), n(1000)))).toBe(5);
	});
});

describe('depreciation', () => {
	it('matches the textbook schedules', () => {
		expect(num(sln(n(10_000), n(1000), n(5)))).toBe(1800);
		expect(num(syd(n(10_000), n(1000), n(5), n(1)))).toBe(3000);
		expect(num(ddb(n(10_000), n(1000), n(5), n(1)))).toBe(4000);
		expect(code(() => sln(n(1), n(0), n(0)))).toBe(5);
		expect(code(() => ddb(n(1), n(0), n(5), n(6)))).toBe(5);
		expect(num(sln(vStr('10'), vStr('1'), vStr('3')))).toBe(3);
	});
});
