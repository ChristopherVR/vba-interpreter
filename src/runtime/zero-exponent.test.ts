import { describe, expect, it } from 'vitest';
import { cBool, cCur, cDbl, cDec, cLng, val } from './conversion';
import { TRUE, vCur, vDbl, vDec, vLng, vStr } from './value';

describe('Excel decimal text with an all-zero mantissa', () => {
	it.each([
		['-0', -0],
		['-0E-351', -0],
		['-0.00E257', -0],
		['0E255', 0],
		['0.0E256', 0],
		['0E256', 2 ** -767],
		['-0.00E258', -(2 ** -767)],
		['000D307', 2 ** -767],
		['0E+0308', 2 ** -767],
		['0.0E309', 2 ** -767],
		['0E-255', 0],
		['0.0E-255', 3.5953862697246317e52],
		['-0E-308', -3.595386269724632],
		['0E-350', 3.595386269724632e-42],
		['0E-351', 0],
		['0E-999999999', 0],
		['1E-350', 0],
		['1E308', 1e308],
	])('applies the effective exponent in %s', (text, expected) => {
		expect(cDbl(vStr(text))).toEqual(vDbl(expected));
		expect(val(vStr(text))).toEqual(vDbl(expected));
	});

	it('counts fractional zeros even without an explicit exponent', () => {
		const text = vStr('0.' + '0'.repeat(300));
		expect(cDbl(text)).toEqual(vDbl(359538626.9724632));
		expect(val(text)).toEqual(cDbl(text));
	});

	it('keeps fixed-point and integral destinations exact', () => {
		const text = vStr('0E-308');
		expect(cBool(text)).toEqual(TRUE);
		expect(cDec(text)).toEqual(vDec(0n));
		expect(cCur(text)).toEqual(vCur(0n));
		expect(cLng(text)).toEqual(vLng(0));
	});

	it.each(['-0E309', '0.00E311', '0E999999999'])('overflows on %s', (text) => {
		expect(() => cDbl(vStr(text))).toThrowError(expect.objectContaining({ number: 6 }));
		expect(() => val(vStr(text))).toThrowError(expect.objectContaining({ number: 6 }));
	});
});
