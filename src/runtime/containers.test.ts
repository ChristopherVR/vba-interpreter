import { describe, expect, it } from 'vitest';
import { arrayOf, VbaArray } from './array';
import { copyValue } from './copy';
import { VbaRuntimeError } from './errors';
import { cell, elemRef, fieldRef, tempRef } from './ref';
import { defineUdt } from './udt';
import { VT, vArr, vDbl, vInt, vLng, vStr, vUdt, type Value } from './value';

const code = (f: () => unknown): number | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};

describe('VbaArray', () => {
	it('stores column-major with arbitrary lower bounds', () => {
		const a = new VbaArray(VT.Long, [
			{ lo: 1, hi: 2 },
			{ lo: -1, hi: 0 },
		]);
		a.set([1, -1], vInt(1));
		a.set([2, -1], vInt(2));
		a.set([1, 0], vInt(3));
		expect(a.values().map((v) => (v as { v: number }).v)).toEqual([1, 2, 3, 0]);
		expect(a.get([1, 0])).toEqual(vLng(3));
		expect(a.lbound(2)).toBe(-1);
		expect(code(() => a.get([3, 0]))).toBe(9);
		expect(code(() => a.get([1]))).toBe(9);
		expect(code(() => a.lbound(3))).toBe(9);
	});

	it('coerces elements to the element type', () => {
		const a = new VbaArray(VT.Integer, [{ lo: 0, hi: 0 }]);
		a.set([0], vDbl(2.5));
		expect(a.get([0])).toEqual(vInt(2));
		expect(code(() => a.set([0], vLng(40_000)))).toBe(6);
		const objects = new VbaArray(VT.Object, [{ lo: 0, hi: 0 }]);
		expect(code(() => objects.set([0], vInt(1)))).toBe(424);
	});

	it('follows the ReDim Preserve rules', () => {
		const a = new VbaArray(VT.Variant, [
			{ lo: 0, hi: 1 },
			{ lo: 0, hi: 1 },
		]);
		a.set([1, 1], vStr('x'));
		a.redim(
			[
				{ lo: 0, hi: 1 },
				{ lo: 0, hi: 3 },
			],
			true,
		);
		expect(a.get([1, 1])).toEqual(vStr('x'));
		expect(a.ubound(2)).toBe(3);
		expect(
			code(() =>
				a.redim(
					[
						{ lo: 0, hi: 1 },
						{ lo: 0, hi: 3 },
						{ lo: 0, hi: 0 },
					],
					true,
				),
			),
		).toBe(9);
		expect(
			code(() =>
				a.redim(
					[
						{ lo: 0, hi: 2 },
						{ lo: 0, hi: 3 },
					],
					true,
				),
			),
		).toBe(9);
		expect(
			code(() =>
				a.redim(
					[
						{ lo: 1, hi: 1 },
						{ lo: 0, hi: 3 },
					],
					true,
				),
			),
		).toBe(9);
		a.redim([{ lo: 5, hi: 6 }]);
		expect(a.lbound()).toBe(5);
		expect(a.get([5])).toEqual({ vt: 0 });
	});

	it('refuses to resize fixed or locked arrays', () => {
		const fixed = new VbaArray(VT.Long, [{ lo: 0, hi: 2 }], { fixed: true });
		expect(code(() => fixed.redim([{ lo: 0, hi: 3 }]))).toBe(10);
		fixed.set([1], vInt(7));
		fixed.erase();
		expect(fixed.get([1])).toEqual(vLng(0));
		const dynamic = new VbaArray(VT.Long, [{ lo: 0, hi: 2 }]);
		dynamic.locked++;
		expect(code(() => dynamic.redim([{ lo: 0, hi: 3 }]))).toBe(10);
		dynamic.locked--;
		dynamic.erase();
		expect(code(() => dynamic.ubound())).toBe(9);
	});

	it('copies on assignment, deeply', () => {
		const inner = vArr(arrayOf([vInt(1)]));
		const outer = vArr(arrayOf([inner]));
		const copy = copyValue(outer) as { v: VbaArray };
		(copy.v.get([0]) as { v: VbaArray }).v.set([0], vInt(9));
		expect((outer.v.get([0]) as { v: VbaArray }).v.get([0]) as Value).toEqual(vInt(1));
	});

	it('builds Array() with Option Base and an empty array with UBound -1', () => {
		expect(arrayOf([vInt(1)], 1).lbound()).toBe(1);
		const empty = arrayOf([]);
		expect([empty.lbound(), empty.ubound()]).toEqual([0, -1]);
	});
});

describe('user-defined types', () => {
	const Point = defineUdt('Point', [
		{ name: 'X', vt: VT.Long },
		{ name: 'Label', vt: VT.String, fixedLength: 3 },
		{
			name: 'Tags',
			vt: VT.Array,
			array: () => new VbaArray(VT.String, [{ lo: 1, hi: 2 }], { fixed: true }),
		},
	]);
	const Line = defineUdt('Line', [{ name: 'A', vt: VT.UserDefinedType, type: Point }]);

	it('coerces fields and keeps fixed-length strings', () => {
		const p = Point.create();
		p.set('x', vDbl(3.5));
		p.set('LABEL', vStr('abcdef'));
		expect(p.get('X')).toEqual(vLng(4));
		expect(p.get('label')).toEqual(vStr('abc'));
		expect(code(() => p.get('nope'))).toBe(438);
	});

	it('has value semantics, including nested UDTs and array fields', () => {
		const l = Line.create();
		const copy = copyValue(vUdt(l)) as { v: typeof l };
		(copy.v.get('A') as { v: ReturnType<typeof Point.create> }).v.set('X', vInt(5));
		expect((l.get('A') as { v: ReturnType<typeof Point.create> }).v.get('X')).toEqual(vLng(0));
		expect(code(() => l.set('A', vInt(1)))).toBe(13);
	});
});

describe('ByRef cells', () => {
	it('coerces stores to a declared type', () => {
		const c = cell(vInt(0), VT.Integer);
		c.set(vStr('41.5'));
		expect(c.get()).toEqual(vInt(42));
		expect(code(() => c.set(vStr('x')))).toBe(13);
	});

	it('reaches array elements and UDT fields, and checks bounds on each access', () => {
		const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 1 }]);
		const r = elemRef(a, [1]);
		r.set(vStr('v'));
		expect(a.get([1])).toEqual(vStr('v'));
		a.redim([{ lo: 0, hi: 0 }]);
		expect(code(() => r.get())).toBe(9);
		const p = defineUdt('P', [{ name: 'N', vt: VT.Long }]).create();
		fieldRef(p, 'n').set(vInt(3));
		expect(p.get('N')).toEqual(vLng(3));
	});

	it('gives properties passed ByRef a temporary', () => {
		const t = tempRef(vInt(1));
		t.set(vInt(2));
		expect(t.get()).toEqual(vInt(2));
	});
});
