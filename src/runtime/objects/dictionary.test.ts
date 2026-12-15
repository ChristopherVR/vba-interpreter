import { describe, expect, it } from 'vitest';
import { VbaRuntimeError } from '../errors';
import type { VbaObject } from '../host';
import { counted, release, retain } from '../lifetime';
import { makeLimits } from '../limits';
import { createSession } from '../session';
import {
	EMPTY,
	NULL,
	vBool,
	vCur,
	vDbl,
	vErr,
	vInt,
	vLng,
	vObj,
	vSng,
	vStr,
	type Value,
} from '../value';
import { arrayOf } from '../array-build';
import { binaryString } from '../binary-string';
import { vArr } from '../value';
import { createDictionary } from './dictionary';
import { hashKey, keyText } from './dictionary-keys';

/** A string of UTF-16 code units. */
const u = (...units: number[]): string => String.fromCharCode(...units);

const code = (f: () => unknown): number | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};

const newDict = (limits?: Parameters<typeof makeLimits>[0]): VbaObject =>
	createDictionary(createSession(limits ? { limits: makeLimits(limits) } : {}));

const add = (d: VbaObject, k: Value, v: Value): unknown => d.call('Add', [k, v]);
const has = (d: VbaObject, k: Value): boolean => (d.get('Exists', [k]) as { v: boolean }).v;
const count = (d: VbaObject): number => (d.get('Count', []) as { v: number }).v;
const keys = (d: VbaObject): Value[] => {
	const a = d.get('Keys', []) as { v: { values(): readonly Value[] } };
	return [...a.v.values()];
};

describe('Scripting.Dictionary', () => {
	it('adds, reads, replaces and removes items', () => {
		const d = newDict();
		expect(d.typeName()).toBe('Dictionary');
		add(d, vStr('a'), vInt(1));
		add(d, vInt(3), vStr('three'));
		expect(d.get('', [vStr('a')])).toEqual(vInt(1));
		expect(d.get('Item', [vDbl(3)])).toEqual(vStr('three'));
		d.let('', [vStr('a')], vInt(10));
		expect(d.get('', [vStr('a')])).toEqual(vInt(10));
		expect(code(() => add(d, vStr('a'), vInt(2)))).toBe(457);
		d.call('Remove', [vStr('a')]);
		expect(code(() => d.call('Remove', [vStr('a')]))).toBe(32811);
		expect(count(d)).toBe(1);
		d.call('RemoveAll', []);
		expect(count(d)).toBe(0);
	});

	it('adds a key read through Item with the value Empty', () => {
		const d = newDict();
		expect(d.get('', [vStr('x')])).toEqual(EMPTY);
		expect(count(d)).toBe(1);
		expect(has(d, vStr('y'))).toBe(false);
		expect(count(d)).toBe(1);
	});

	it('raises the errors Office raises', () => {
		const d = newDict();
		add(d, vStr('a'), vInt(1));
		const arr = vArr(arrayOf([vInt(1)]));
		expect(code(() => add(d, arr, vInt(1)))).toBe(5);
		expect(code(() => d.get('Exists', [arr]))).toBe(5);
		expect(code(() => d.call('Add', [vStr('b')]))).toBe(450);
		expect(code(() => d.let('Count', [], vInt(5)))).toBe(450);
		expect(code(() => d.get('Keys', [vInt(0)]))).toBe(451);
		expect(code(() => d.get('Key', [vStr('a')]))).toBe(438);
		expect(code(() => d.let('Key', [vStr('zz')], vStr('y')))).toBe(32811);
		expect(code(() => d.let('CompareMode', [], vInt(1)))).toBe(5);
		expect(code(() => d.get('HashVal', [arr]))).toBe(5);
	});

	it('takes any CompareMode from 0 up while it is empty', () => {
		const d = newDict();
		expect(code(() => d.let('CompareMode', [], vInt(-1)))).toBe(5);
		expect(code(() => d.let('CompareMode', [], vStr('x')))).toBe(13);
		d.let('CompareMode', [], vDbl(1.6));
		expect(d.get('CompareMode', [])).toEqual(vLng(2));
		d.let('CompareMode', [], vInt(1033));
		add(d, vStr('Stra' + u(0xdf) + 'e'), vInt(1));
		expect(has(d, vStr('STRASSE'))).toBe(true);
		d.let('CompareMode', [], vInt(1033));
	});

	it('files keys by value across numeric subtypes, and a Single against floats', () => {
		const d = newDict();
		add(d, vInt(1), vStr('one'));
		expect(has(d, vDbl(1))).toBe(true);
		expect(has(d, vCur(10000n))).toBe(true);
		expect(has(d, vStr('1'))).toBe(false);
		add(d, vDbl(0.1), vStr('tenth'));
		expect(has(d, vSng(0.1))).toBe(true);
		add(d, vSng(16777216), vStr('big'));
		expect(has(d, vLng(16777217))).toBe(false);
		add(d, vBool(true), vStr('true'));
		expect(has(d, vInt(-1))).toBe(true);
		expect(has(d, NULL)).toBe(false);
		add(d, vErr(5), vStr('error'));
		expect(has(d, vErr(5))).toBe(true);
		expect(has(d, vErr(6))).toBe(false);
	});

	it('matches Empty with "" and zero, preferring the newer key', () => {
		const d = newDict();
		add(d, vStr(''), vStr('s'));
		add(d, vInt(0), vStr('n'));
		expect(d.get('', [EMPTY])).toEqual(vStr('n'));
		expect(code(() => add(d, EMPTY, vInt(1)))).toBe(457);
		d.call('Remove', [EMPTY]);
		expect(keys(d)).toEqual([vStr('')]);
	});

	it('distinguishes all one-byte keys, with Empty resolving the most recent match', () => {
		const d = newDict({ maxCollectionItems: 258 });
		add(d, vStr(''), vStr('text'));
		add(d, vInt(0), vStr('number'));
		for (let i = 0; i < 256; i++) add(d, binaryString('', i), vInt(i));
		expect(count(d)).toBe(258);
		expect(code(() => add(d, binaryString('x', 1), EMPTY))).toBe(7);
		expect(code(() => add(d, binaryString('', 0), EMPTY))).toBe(457);
		expect(code(() => add(d, EMPTY, EMPTY))).toBe(457);
		for (let i = 255; i >= 0; i--) {
			expect(d.get('', [EMPTY])).toEqual(vInt(i));
			expect(d.get('', [binaryString('', i)])).toEqual(vInt(i));
			d.call('Remove', [EMPTY]);
		}
		expect(keys(d)).toEqual([vStr(''), vInt(0)]);
		d.call('RemoveAll', []);
		expect(has(d, EMPTY)).toBe(false);
		add(d, EMPTY, vInt(5));
		expect(has(d, binaryString('', 0))).toBe(true);
		expect(has(d, binaryString('\0', 0))).toBe(false);
	});

	it('keeps the original bytes when assigning an equivalent key', () => {
		const first = binaryString('', 1);
		const second = binaryString('', 2);
		const d = newDict();
		add(d, first, vStr('a'));
		add(d, second, vStr('b'));
		d.let('Key', [first], EMPTY);
		d.let('Key', [second], EMPTY);
		expect(keys(d)).toEqual([first, second]);
		expect(d.get('', [EMPTY])).toEqual(vStr('b'));
		d.call('RemoveAll', []);
		d.let('CompareMode', [], vInt(1));
		add(d, first, vStr('a'));
		d.let('Key', [first], second);
		expect(keys(d)).toEqual([first]);
	});

	it('checks the complete byte length for host-supplied keys and hashes', () => {
		const d = newDict({ maxStringLength: 2 });
		const fits = binaryString('A', 0);
		const over = binaryString('AA', 0);
		add(d, fits, EMPTY);
		expect(code(() => add(d, over, EMPTY))).toBe(14);
		expect(code(() => d.get('HashVal', [over]))).toBe(14);
		expect(code(() => d.let('Key', [fits], over))).toBe(14);
		expect(keys(d)).toEqual([fits]);
	});

	it('compares objects by identity, and Nothing with Nothing', () => {
		const d = newDict();
		const a = newDict();
		const b = newDict();
		add(d, vObj(a), vInt(1));
		expect(has(d, vObj(a))).toBe(true);
		expect(has(d, vObj(b))).toBe(false);
		add(d, vObj(null), vInt(2));
		expect(has(d, vObj(null))).toBe(true);
		expect(has(d, EMPTY)).toBe(false);
	});

	it('renames keys in place', () => {
		const d = newDict();
		add(d, vStr('a'), vInt(1));
		add(d, vStr('b'), vInt(2));
		d.let('Key', [vStr('a')], vStr('z'));
		expect(keys(d)).toEqual([vStr('z'), vStr('b')]);
		expect(code(() => d.let('Key', [vStr('z')], vStr('b')))).toBe(457);
		d.let('Key', [vStr('z')], vStr('z'));
	});

	it('enumerates live, reading the next key before the body runs', () => {
		const d = newDict();
		for (const k of ['a', 'b', 'c', 'd']) add(d, vStr(k), vInt(0));
		const seen: string[] = [];
		for (const k of d.enumerate!() as Iterable<Value>) {
			const s = (k as { v: string }).v;
			seen.push(s);
			if (s === 'a') {
				d.call('Remove', [vStr('b')]);
				d.call('Remove', [vStr('c')]);
				add(d, vStr('e'), vInt(0));
			}
			if (s === 'e') add(d, vStr('f'), vInt(0));
		}
		expect(seen).toEqual(['a', 'd', 'e']);
	});

	it('hashes as Office does', () => {
		const s = createSession();
		const h = (v: Value, mode = 0): number => hashKey(v, mode, s, () => 0);
		expect(h(vStr('abc'))).toBe(974);
		expect(h(vStr('a'.repeat(55)))).toBe(310);
		expect(h(vInt(1))).toBe(161);
		expect(h(vDbl(1.5))).toBe(573);
		expect(h(vLng(10000000))).toBe(0);
		expect(h(vLng(9999999))).toBe(747);
		expect(h(vErr(5))).toBe(937);
		expect(h(vStr(u(0xdf)), 1)).toBe(h(vStr('ss')));
		expect(keyText(u(0xc6) + u(0x152) + u(0xde), 1)).toBe('aeoeth');
		expect(keyText(u(0xdf), 2)).toBe(u(0xdf));
	});

	it('respects the collection limit, also when a read adds a key', () => {
		const d = newDict({ maxCollectionItems: 2 });
		add(d, vInt(1), EMPTY);
		add(d, vInt(2), EMPTY);
		expect(code(() => add(d, vInt(3), EMPTY))).toBe(7);
		expect(code(() => d.get('', [vInt(3)]))).toBe(7);
	});

	it('holds references to its keys and items, and lets them go with itself', () => {
		let refs = 0;
		const item = counted(
			Object.assign(newDict(), {
				retain: () => void refs++,
				release: () => void refs--,
				escape: () => undefined,
			}),
		);
		const d = newDict();
		retain(vObj(d));
		add(d, vStr('a'), vObj(item));
		d.set('', [vStr('b')], vObj(item));
		expect(refs).toBe(2);
		d.call('Remove', [vStr('a')]);
		expect(refs).toBe(1);
		release(vObj(d));
		expect(refs).toBe(0);
		retain(vObj(d));
		expect(refs).toBe(1);
		d.let('', [vStr('b')], vInt(1));
		expect(refs).toBe(0);
	});
});
