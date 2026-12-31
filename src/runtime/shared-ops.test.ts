// The executor-shared runtime pieces: the For Each cursor, Let through a read-only member's
// result, TypeOf, and default members that answer synchronously or later.
import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { collectionObject } from './collection';
import { VbaRuntimeError } from './errors';
import { ForEachCursor } from './for-each';
import { hostClass } from './host-class';
import { letMember } from './let-member';
import { resolveDefaultMaybe } from './scalar';
import { typeIs } from './type-is';
import { VT, vLng, type Value } from './value';

const number = (f: () => unknown): number | null => {
	try {
		f();
		return null;
	} catch (e) {
		return e instanceof VbaRuntimeError ? e.number : -1;
	}
};

describe('ForEachCursor', () => {
	it('walks an array, locking it until the loop ends', () => {
		const a = new VbaArray(VT.Long, [{ lo: 1, hi: 2 }]);
		a.set([1], vLng(5));
		const c = new ForEachCursor({ vt: 8192, v: a });
		expect(c.next()).toBe(true);
		expect(c.current).toEqual(vLng(5));
		expect(number(() => a.redim([{ lo: 1, hi: 3 }]))).toBe(10);
		expect(c.next()).toBe(true);
		expect(c.next()).toBe(false);
		expect(a.locked).toBe(0);
	});

	it('unlocks on close and raises 92, 424 and 13 for bad groups', () => {
		const a = new VbaArray(VT.Long, [{ lo: 0, hi: 0 }]);
		const c = new ForEachCursor(a);
		c.close();
		c.close();
		expect(a.locked).toBe(0);
		expect(number(() => new ForEachCursor(new VbaArray(VT.Long)))).toBe(92);
		expect(number(() => new ForEachCursor({ vt: 9, v: null }))).toBe(424);
		expect(number(() => new ForEachCursor({ vt: 0 }))).toBe(13);
		expect(number(() => new ForEachCursor(vLng(1)))).toBe(13);
	});

	it('walks a Collection and runs a broken loop once', () => {
		const col = collectionObject();
		void col.call('Add', [vLng(1)]);
		const c = new ForEachCursor({ vt: 9, v: col });
		const { next } = c;
		expect(next()).toBe(true);
		expect(next()).toBe(false);
		const b = ForEachCursor.broken();
		expect([b.broken, b.next()]).toEqual([true, true]);
		expect(number(() => b.next())).toBe(92);
	});
});

const Cell = hostClass<{ value: Value }>({
	name: 'Range',
	defaultMember: 'Value',
	members: {
		Value: {
			get: (s) => s.value,
			let: (s, _a, v) => {
				s.value = v;
			},
		},
	},
});

describe('shared object operations', () => {
	it('lets the default member of a read-only member result (error 383)', () => {
		const target = Cell({ value: vLng(0) });
		const app = hostClass<null>({
			name: 'Application',
			members: { ActiveCell: { get: () => ({ vt: 9, v: target }) } },
		})(null);
		void letMember(app, 'ActiveCell', [], vLng(5));
		expect(target.get('Value', [])).toEqual(vLng(5));
	});

	it('compares TypeOf by the last name part, with Object matching everything', () => {
		const v: Value = { vt: 9, v: Cell({ value: vLng(0) }) };
		expect(typeIs(v, 'Excel.Range')).toBe(true);
		expect(typeIs(v, 'object')).toBe(true);
		expect(typeIs(v, 'Worksheet')).toBe(false);
		expect(typeIs(v, 'IShape', () => ({ name: 'C', implements: ['IShape'] }))).toBe(true);
		// Excel answers False for a Variant that holds a number.
		expect(typeIs(vLng(1), 'Range')).toBe(false);
		expect(number(() => typeIs({ vt: 9, v: null }, 'Range'))).toBe(91);
	});

	it('resolves default members synchronously unless one answers later', async () => {
		const sync = { vt: 9, v: Cell({ value: vLng(7) }) } as Value;
		expect(resolveDefaultMaybe(sync)).toEqual(vLng(7));
		const later = hostClass<null>({
			name: 'Later',
			defaultMember: 'Value',
			members: { Value: { get: async () => vLng(8) } },
		})(null);
		const r = resolveDefaultMaybe({ vt: 9, v: later });
		expect(r).toBeInstanceOf(Promise);
		expect(await r).toEqual(vLng(8));
	});
});
