import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { arrayOf, assignArray } from './array-build';
import { collectionObject } from './collection';
import { copyValue } from './copy';
import { VbaRuntimeError } from './errors';
import { cell, elemRef, fieldRef, tempRef } from './ref';
import { defineUdt, type Udt } from './udt';
import { lsetRecord } from './udt-lset';
import { VT, vArr, vDbl, vInt, vLng, vObj, vStr, vUdt, type Value } from './value';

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
	it('retains fixed string element widths in copies without converting ordinary string arrays', () => {
		const source = new VbaArray(VT.String, [{ lo: 0, hi: 0 }], {
			fixed: true,
			fixedStringLength: 3,
		});
		source.set1(0, vStr('ab'));
		const copy = assignArray(VT.String, vArr(source), undefined, 3);
		copy.set1(0, vStr('wxyz'));
		expect(source.get1(0)).toEqual(vStr('ab '));
		expect(copy.get1(0)).toEqual(vStr('wxy'));
		expect(code(() => assignArray(VT.String, vArr(source)))).toBe(13);
		expect(code(() => assignArray(VT.String, vArr(source), undefined, 4))).toBe(13);
		source.erase();
		expect(source.get1(0)).toEqual(vStr('\0\0\0'));
	});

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

describe('review regressions: indexes, copies and collections', () => {
	it('rounds a fractional index half to even, as Office does', () => {
		const a = new VbaArray(VT.Long, [{ lo: 0, hi: 3 }]);
		a.set([2], vLng(7));
		a.set([0], vLng(5));
		expect(a.get([1.5])).toEqual(vLng(7));
		expect(a.get([0.5])).toEqual(vLng(5));
		expect(a.get1(2.5)).toEqual(vLng(7));
		a.set([1.5], vLng(9));
		expect(a.get([2])).toEqual(vLng(9));
		expect(Object.keys(a.data)).toEqual(['0', '1', '2', '3']);
	});

	it('the stores copy arrays on assignment; executors never copy', () => {
		const a = arrayOf([vInt(1)]);
		const c = collectionObject();
		c.call('Add', [vArr(a)]);
		a.set([0], vInt(2));
		const held = c.get('', [vInt(1)]) as Value;
		expect(held.vt === 8192 && held.v.get([0])).toEqual(vInt(1));
		const outer = new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }]);
		outer.set([0], vArr(a));
		a.set([0], vInt(3));
		const inner = outer.get([0]);
		expect(inner.vt === 8192 && inner.v.get([0])).toEqual(vInt(2));
		const v = cell(vArr(a));
		a.set([0], vInt(4));
		const kept = v.get();
		expect(kept.vt === 8192 && kept.v.get([0])).toEqual(vInt(3));
	});

	it('copies self-containing and deeply nested arrays without recursion', () => {
		const loop = new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }]);
		loop.data[0] = vArr(loop);
		const copied = copyValue(vArr(loop));
		expect(copied.vt === 8192 && copied.v !== loop).toBe(true);
		let deep: Value = vInt(1);
		for (let i = 0; i < 20_000; i++) {
			const a = new VbaArray(VT.Variant, [{ lo: 0, hi: 0 }]);
			a.data[0] = deep;
			deep = vArr(a);
		}
		expect(() => copyValue(deep)).not.toThrow();
	});

	it('a Variant array may move the last lower bound under ReDim Preserve; a typed one may not', () => {
		const v = arrayOf([vInt(1), vInt(2), vInt(3)]);
		v.redim([{ lo: -1, hi: 1 }], true, true);
		expect([v.lbound(1), v.get([-1])]).toEqual([-1, vInt(1)]);
		const typed = new VbaArray(VT.Long, [{ lo: 1, hi: 3 }]);
		expect(code(() => typed.redim([{ lo: 0, hi: 3 }], true))).toBe(9);
	});

	it('finds Collection keys in constant time, folding case, width and ß', () => {
		const c = collectionObject();
		for (let i = 0; i < 50_000; i++) c.call('Add', [vInt(i), vStr(`k${i}`)]);
		const start = performance.now();
		for (let i = 0; i < 50_000; i++) c.get('', [vStr(`K${i}`)]);
		expect(performance.now() - start).toBeLessThan(1000);
		c.call('Add', [vInt(1), vStr('straße')]);
		expect(c.get('', [vStr('STRASSE')])).toEqual(vInt(1));
		expect(code(() => c.get('', [vStr('straßeé')]))).toBe(5);
	});

	it('reports wrong argument counts as 450 and a Let on an item as 424', () => {
		const c = collectionObject();
		expect(code(() => c.call('Add', []))).toBe(450);
		expect(code(() => c.call('Add', [vInt(1), vStr('k'), vInt(1), vInt(2), vInt(3)]))).toBe(450);
		c.call('Add', [vInt(1)]);
		expect(code(() => c.let('', [vInt(1)], vInt(5)))).toBe(424);
		expect(code(() => c.get('Nope', []))).toBe(438);
	});

	it('starts a fixed-length String field as NULs and pads assignments with spaces', () => {
		const T = defineUdt('T', [{ name: 'Zip', vt: VT.String, fixedLength: 5 }]);
		const u = T.create();
		expect(u.get('Zip')).toEqual(vStr('\u0000'.repeat(5)));
		u.set('Zip', vStr('ab'));
		expect(u.get('Zip')).toEqual(vStr('ab   '));
	});
});

describe('LSet between records', () => {
	it('copies the source image, padded with spaces or cut to the target', () => {
		const Short = defineUdt('Short', [{ name: 'A', vt: VT.String, fixedLength: 3 }]);
		const Long2 = defineUdt('Long2', [
			{ name: 'A', vt: VT.String, fixedLength: 2 },
			{ name: 'B', vt: VT.String, fixedLength: 4 },
		]);
		const s = Short.create();
		s.set('A', vStr('xyz'));
		const t = Long2.create();
		lsetRecord(t, vUdt(s));
		expect([t.get('A'), t.get('B')]).toEqual([vStr('xy'), vStr('z   ')]);
		const n = defineUdt('N', [{ name: 'X', vt: VT.String }]).create();
		expect(code(() => lsetRecord(n, vUdt(s)))).toBe(445);
	});

	// [MS-VBAL] 5.4.3.6 copies the data of the source into the target; between variables of one
	// type every field lands on itself, references included.
	it('copies a record of the same type whatever its fields hold', () => {
		const Inner = defineUdt('Inner', [{ name: 'V', vt: VT.Variant }]);
		const names = () => new VbaArray(VT.String, [{ lo: 1, hi: 2 }], { fixed: true });
		const Rec = defineUdt('Rec', [
			{ name: 'S', vt: VT.String },
			{ name: 'N', vt: VT.Long },
			{ name: 'O', vt: VT.Object },
			{ name: 'I', vt: VT.UserDefinedType, type: Inner },
			{ name: 'A', vt: VT.Array, array: names },
			{ name: 'D', vt: VT.Array, array: () => new VbaArray(VT.Long, [{ lo: 0, hi: 1 }]) },
		]);
		const object = vObj(collectionObject());
		const s = Rec.create();
		s.set('S', vStr('text'));
		s.set('N', vLng(7));
		s.set('O', object);
		(s.get('I') as { v: Udt }).v.set('V', vStr('inner'));
		(s.get('A') as { v: VbaArray }).v.set([2], vStr('two'));
		(s.get('D') as { v: VbaArray }).v.set([1], vLng(9));
		const t = Rec.create();
		const kept = (t.get('A') as { v: VbaArray }).v;
		lsetRecord(t, vUdt(s));
		expect([t.get('S'), t.get('N'), t.get('O')]).toEqual([vStr('text'), vLng(7), object]);
		expect((t.get('I') as { v: Udt }).v.get('V')).toEqual(vStr('inner'));
		expect((t.get('A') as { v: VbaArray }).v).toBe(kept);
		expect(kept.get([2])).toEqual(vStr('two'));
		// The records stay independent.
		(s.get('D') as { v: VbaArray }).v.set([1], vLng(1));
		(s.get('A') as { v: VbaArray }).v.set([2], vStr('x'));
		expect((t.get('D') as { v: VbaArray }).v.get([1])).toEqual(vLng(9));
		expect(kept.get([2])).toEqual(vStr('two'));
		lsetRecord(t, vUdt(t));
		expect(t.get('S')).toEqual(vStr('text'));
		expect(code(() => lsetRecord(t, s.get('I')))).toBe(445);
	});

	it('copies the bytes of plain fields where Office aligns them', () => {
		const Parts = defineUdt('Parts', [
			{ name: 'Lo', vt: VT.Integer },
			{ name: 'Hi', vt: VT.Integer },
			{
				name: 'Rest',
				vt: VT.Array,
				array: () => new VbaArray(VT.Byte, [{ lo: 0, hi: 11 }], { fixed: true }),
			},
		]);
		const Whole = defineUdt('Whole', [
			{ name: 'L', vt: VT.Long },
			{ name: 'D', vt: VT.Double },
		]);
		const w = Whole.create();
		w.set('L', vLng(0x20001));
		w.set('D', vDbl(1));
		const p = Parts.create();
		lsetRecord(p, vUdt(w));
		expect([p.get('Lo'), p.get('Hi')]).toEqual([vInt(1), vInt(2)]);
		const rest = p.get('Rest');
		expect(rest.vt === VT.Array && rest.v.values().map((b) => 'v' in b && b.v)).toEqual([
			0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xf0, 0x3f,
		]);
		// A shorter source leaves what follows it alone.
		const One = defineUdt('One', [{ name: 'I', vt: VT.Integer }]);
		const one = One.create();
		one.set('I', vInt(9));
		lsetRecord(w, vUdt(one));
		expect([w.get('L'), w.get('D')]).toEqual([vLng(0x20009), vDbl(1)]);
	});
});

describe('review regressions: UDT array fields', () => {
	it('a fixed Long(1 To 3) field refuses a Variant() array (Office: 13)', () => {
		const T = defineUdt('Arr', [
			{
				name: 'A',
				vt: VT.Array,
				array: () => new VbaArray(VT.Long, [{ lo: 1, hi: 3 }], { fixed: true }),
			},
		]);
		const u = T.create();
		expect(code(() => u.set('A', vArr(arrayOf([vInt(1), vInt(2), vInt(3)], 1))))).toBe(13);
		const same = new VbaArray(VT.Long, [{ lo: 1, hi: 3 }]);
		same.set([2], vLng(7));
		u.set('A', vArr(same));
		const a = u.get('A');
		expect(a.vt === 8192 && a.v.get([2])).toEqual(vLng(7));
	});
});

// Observed on desktop Excel 16.0.20625: Collection For Each keeps a live next-entry cursor.
describe('live Collection For Each', () => {
	const make = (items: string[]) => {
		const c = collectionObject();
		for (const s of items) c.call('Add', [vStr(s), vStr(s)]);
		return c;
	};
	const visit = (c: ReturnType<typeof collectionObject>, act: (s: string) => void): string => {
		let out = '';
		for (const v of c.enumerate!() as Iterable<Value>) {
			const s = v.vt === VT.String ? v.v : '';
			out += s;
			act(s);
		}
		return out;
	};

	it('matches Excel when items are added or removed during iteration', () => {
		const c1 = make(['a', 'b', 'c']);
		expect(visit(c1, (s) => s === 'b' && void c1.call('Remove', [vStr('b')]))).toBe('abc');

		const c2 = make(['a', 'b', 'c']);
		expect(visit(c2, (s) => s === 'a' && void c2.call('Remove', [vStr('b')]))).toBe('ac');

		const c3 = make(['a', 'b', 'c']);
		expect(visit(c3, (s) => s === 'b' && void c3.call('Remove', [vStr('a')]))).toBe('abc');

		const c4 = make(['a', 'b', 'c']);
		expect(
			visit(c4, (s) => {
				if (s === 'b') {
					c4.call('Add', [vStr('x'), vStr('x'), vStr('a')]);
					c4.call('Add', [vStr('y'), vStr('y'), undefined as unknown as Value, vStr('b')]);
				}
			}),
		).toBe('abc');

		const c5 = make(['a', 'b', 'c', 'd']);
		expect(
			visit(c5, (s) => {
				if (s === 'b') {
					c5.call('Remove', [vStr('b')]);
					c5.call('Remove', [vStr('c')]);
				}
			}),
		).toBe('abd');

		const c6 = make(['a', 'b']);
		expect(visit(c6, (s) => s === 'a' && void c6.call('Add', [vStr('c'), vStr('c')]))).toBe('abc');

		const c7 = make(['a']);
		expect(visit(c7, (s) => s === 'a' && void c7.call('Add', [vStr('b'), vStr('b')]))).toBe('a');
	});
});
