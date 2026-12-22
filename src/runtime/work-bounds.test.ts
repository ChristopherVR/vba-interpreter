// Operations whose work or memory could outgrow their input: trimming, copying nested arrays,
// creating nested records, fixed-length strings, releasing nested stores, and Format.
import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { arrayOf } from './array-build';
import { collectionObject } from './collection';
import { copyValue } from './copy';
import { DEFAULT_ENV, makeEnv } from './env';
import { VbaAbort, VbaRuntimeError, errorMessage } from './errors';
import { MAX_FORMAT_LENGTH, format, formatNumber, formatValue } from './format';
import { counted, release, retain, type Counted } from './lifetime';
import { makeLimits } from './limits';
import { rTrim, trim } from './strings';
import { defineUdt, type UdtField, type UdtType } from './udt';
import { VT, vArr, vDbl, vInt, vLng, vObj, vSng, vStr, vUdt, type Value } from './value';

const errOf = (f: () => unknown): number => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return 0;
};
const small = makeEnv({ limits: makeLimits({ maxNestedElements: 1000 }) });

describe('Trim and RTrim', () => {
	it('keep inner runs of spaces, in linear time', () => {
		const inner = `x${' '.repeat(2_000_000)}x`;
		const started = Date.now();
		expect((rTrim(vStr(`${inner}  `)) as { v: string }).v.length).toBe(inner.length);
		expect((trim(vStr(`  ${inner}  `)) as { v: string }).v.length).toBe(inner.length);
		expect(Date.now() - started).toBeLessThan(2_000);
	});
	it('remove spaces only', () => {
		expect(trim(vStr('  a b\t '))).toEqual(vStr('a b\t'));
		expect(trim(vStr('   '))).toEqual(vStr(''));
		expect(rTrim(vStr(' a '))).toEqual(vStr(' a'));
	});
});

describe('copying nested arrays', () => {
	it('raises 7 past the nested element limit, across the values of one Array call', () => {
		let a: Value = vInt(1);
		const number = errOf(() => {
			for (let i = 0; i < 40; i++) a = vArr(arrayOf([a, a], 0, small));
		});
		// The budget is looked at every few thousand elements, so small limits are met late.
		expect(number).toBe(7);
	});
	it('stops when the meter ends the run', () => {
		const env = makeEnv({
			meter: {
				charge: () => undefined,
				poll: () => {
					throw new VbaAbort('limit');
				},
			},
		});
		const row = vArr(arrayOf([vInt(1), vInt(2)], 0, env));
		const rows = vArr(arrayOf(Array<Value>(100).fill(row), 0, env));
		expect(() => arrayOf(Array<Value>(100).fill(rows), 0, env)).toThrow(VbaAbort);
	});
	it('copies a large jagged array within the default limits', () => {
		const row = vArr(new VbaArray(VT.Variant, [{ lo: 1, hi: 1000 }]));
		const a = arrayOf(Array<Value>(1000).fill(row));
		expect((copyValue(vArr(a)) as { v: VbaArray }).v.count).toBe(1000);
	});
});

describe('nested records', () => {
	const nest = (levels: number): UdtType => {
		let t = defineUdt('R0', [{ name: 'a', vt: VT.Long }]);
		for (let i = 1; i < levels; i++) {
			const f = { vt: VT.UserDefinedType, type: t };
			t = defineUdt(`R${i}`, [
				{ name: 'a', ...f },
				{ name: 'b', ...f },
			]);
		}
		return t;
	};
	it('knows the size of a type and refuses one that is too large before creating it', () => {
		expect(nest(1).size).toBe(3);
		expect(nest(2).size).toBe(8);
		expect(() => nest(5).create()).not.toThrow();
		expect(errOf(() => nest(40).create())).toBe(7);
	});
	it('counts the array fields and the elements of an array of records', () => {
		const rows: UdtField = {
			name: 'x',
			vt: VT.Array,
			count: 1_000_000,
			array: () => new VbaArray(VT.Long, [{ lo: 1, hi: 1_000_000 }]),
		};
		const t = defineUdt('R', [rows]);
		const make = (hi: number) =>
			new VbaArray(VT.UserDefinedType, [{ lo: 1, hi }], {
				init: () => vUdt(t.create()),
				elementSize: t.size,
			});
		expect(make(2).count).toBe(2);
		expect(errOf(() => make(1000))).toBe(7);
		const a = make(1);
		const grown = new VbaArray(VT.UserDefinedType, [{ lo: 1, hi: 1 }], {
			init: () => vUdt(t.create()),
			elementSize: t.size,
		});
		expect(errOf(() => grown.redim([{ lo: 1, hi: 1000 }], true))).toBe(7);
		expect(grown.count).toBe(a.count);
	});
});

describe('String * n', () => {
	it.each([0, -1, 65_527, 2_000_000_000, 1.5])('a field of length %s raises 5', (fixedLength) => {
		expect(errOf(() => defineUdt('R', [{ name: 's', vt: VT.String, fixedLength }]))).toBe(5);
	});
	it.each([1, 65_526])('a field of length %s is made', (fixedLength) => {
		const r = defineUdt('R', [{ name: 's', vt: VT.String, fixedLength }]).create();
		expect((r.get('s') as { v: string }).v).toBe('\0'.repeat(fixedLength));
	});
});

describe('releasing nested stores', () => {
	it('gives back everything in a Collection nested 100,000 deep, and takes it again', () => {
		let live = 0;
		const leaf: Counted = {
			retain: () => void live++,
			release: () => void live--,
			escape: () => undefined,
		};
		let c: Value = vObj(counted(leaf as never));
		for (let i = 0; i < 100_000; i++) {
			const o = collectionObject();
			void o.call('Add', [c]);
			c = vObj(o);
		}
		retain(c);
		expect(live).toBe(1);
		release(c);
		expect(live).toBe(0);
		retain(c);
		expect(live).toBe(1);
	});
	it('releases in the order nested calls would', () => {
		const order: string[] = [];
		const leaf = (name: string): Value =>
			vObj(
				counted({
					retain: () => undefined,
					release: () => void order.push(name),
					escape: () => undefined,
				} as never),
			);
		const list = (...items: Value[]): Value => {
			const o = collectionObject();
			for (const i of items) void o.call('Add', [i]);
			return vObj(o);
		};
		const all = list(leaf('a'), list(leaf('b'), list(leaf('c')), leaf('d')), leaf('e'));
		retain(all);
		release(all);
		expect(order).toEqual(['a', 'b', 'c', 'd', 'e']);
	});
});

describe('Format', () => {
	it('refuses a format string past its limit and applies a long one in full', () => {
		const at = '0'.repeat(MAX_FORMAT_LENGTH);
		expect(errOf(() => formatValue(vDbl(1), `${at}0`, 1, 1))).toBe(7);
		expect(errOf(() => format(vDbl(1), vStr('d'.repeat(8_000_000))))).toBe(7);
		expect(format(vDbl(5), vStr('0'.repeat(300)))).toEqual(vStr('5'.padStart(300, '0')));
	});
	it('reports the work of a long format to the meter', () => {
		let work = 0;
		const env = makeEnv({ meter: { charge: (n) => void (work += n) } });
		formatValue(vDbl(1), '0'.repeat(5000), 1, 1, env);
		expect(work).toBeGreaterThanOrEqual(5000);
	});
	it('does not show an infinite or NaN number as zero', () => {
		const inf = format(vDbl(Infinity), vStr('0.00'));
		expect(inf).toEqual(vStr('1.#INF'));
		expect(format(vDbl(NaN), vStr('0.00'))).toEqual(vStr('-1.#IND'));
		expect(errOf(() => formatNumber(vDbl(-Infinity)))).toBe(6);
		expect(errOf(() => formatNumber(vSng(NaN)))).toBe(6);
		expect(errOf(() => formatNumber(vStr('abc'), vLng(2)))).toBe(13);
		expect(format(vDbl(0), vStr('0.00'), undefined, undefined, DEFAULT_ENV)).toEqual(vStr('0.00'));
	});
});

it('has the message of every number in the trappable errors table', () => {
	expect(errorMessage(298)).toBe('System resource or DLL could not be loaded');
	expect(errorMessage(400)).toBe("Form already displayed; can't show modally");
	expect(errorMessage(521)).toBe("Can't open Clipboard");
	expect(errorMessage(31037)).toBe('Error loading from file');
	expect(errorMessage(31038)).toBe('Application-defined or object-defined error');
});
