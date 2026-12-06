// Let of objects (let-member.ts): the default member read once for a place, the default member of
// an object place, a host's Let and the fallback through a member that has no Let.
import { describe, expect, it } from 'vitest';
import { collectionObject } from './collection';
import { VbaRuntimeError } from './errors';
import type { VbaObject } from './host';
import { hostClass } from './host-class';
import { hostLet, letDefault, letInto, letMember, letPlaceOf, letValue } from './let-member';
import { cell } from './ref';
import { NOTHING, VT, vLng, vStr, type Value } from './value';

const failure = (f: () => unknown): number | null => {
	try {
		f();
		return null;
	} catch (e) {
		return e instanceof VbaRuntimeError ? e.number : -1;
	}
};

const Leaf = hostClass<{ value: Value }>({
	name: 'Leaf',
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

/** An object whose read-only default member returns another object. */
const Wrap = hostClass<{ inner: Value }>({
	name: 'Wrap',
	defaultMember: 'Inner',
	members: { Inner: { get: (s) => s.inner } },
});

const obj = (o: VbaObject): Value => ({ vt: 9, v: o });

describe('letValue', () => {
	it('reads a default member once, keeping an object it returns', () => {
		const leaf = obj(Leaf({ value: vLng(42) }));
		const wrap = obj(Wrap({ inner: leaf }));
		expect(letValue(vLng(1))).toEqual(vLng(1));
		expect(letValue(leaf)).toEqual(vLng(42));
		expect(letValue(wrap)).toBe(leaf);
		expect(letValue(obj(Wrap({ inner: NOTHING })))).toBe(NOTHING);
	});

	it('raises 91 for Nothing, 438 without a default member, 450 when it needs arguments', () => {
		const plain = hostClass<null>({ name: 'Plain', members: {} })(null);
		expect(failure(() => letValue(NOTHING))).toBe(91);
		expect(failure(() => letValue(obj(plain)))).toBe(438);
		expect(failure(() => letValue(obj(collectionObject())))).toBe(450);
	});
});

describe('letInto and letDefault', () => {
	it('keeps the value read once in a Variant, and converts it in a typed place', () => {
		const leaf = obj(Leaf({ value: vLng(42) }));
		const v = cell();
		void letInto(v, 'variant', obj(Wrap({ inner: leaf })));
		expect(v.get()).toBe(leaf);
		const s = cell(vStr(''), VT.String);
		void letInto(s, 'typed', obj(Wrap({ inner: leaf })));
		expect(s.get()).toEqual(vStr('42'));
		expect([letPlaceOf(VT.Object), letPlaceOf(VT.Variant), letPlaceOf(VT.Long)]).toEqual([
			'object',
			'variant',
			'typed',
		]);
	});

	it('awaits a default member that answers later before a typed place converts', async () => {
		const later: VbaObject = {
			...hostClass<null>({
				name: 'Later',
				defaultMember: 'Value',
				members: { Value: { get: async () => vLng(8) } },
			})(null),
			async: true,
		};
		const s = cell(vStr(''), VT.String);
		await letInto(s, 'typed', obj(Wrap({ inner: obj(later) })));
		expect(s.get()).toEqual(vStr('8'));
	});

	it("gives an object place's default member the value as it is", () => {
		const target = Leaf({ value: vLng(0) });
		const wrap = obj(Wrap({ inner: obj(Leaf({ value: vLng(1) })) }));
		void letInto(cell(obj(target)), 'object', wrap);
		expect(target.get('', [])).toBe(wrap);
		expect(failure(() => letDefault(NOTHING, vLng(1)))).toBe(91);
		expect(failure(() => letDefault(vLng(1), vLng(1)))).toBe(424);
		expect(failure(() => letDefault(obj(collectionObject()), vLng(1)))).toBe(438);
	});

	it('assigns through a default member that only returns an object', () => {
		const leaf = Leaf({ value: vLng(0) });
		void letDefault(obj(Wrap({ inner: obj(leaf) })), vLng(9));
		expect(leaf.get('', [])).toEqual(vLng(9));
		expect(failure(() => letDefault(obj(Wrap({ inner: vLng(1) })), vLng(9)))).toBe(383);
	});
});

describe('letMember', () => {
	it('falls back on 451 from a class as on 383 from a host', () => {
		const leaf = Leaf({ value: vLng(0) });
		const cls: VbaObject = {
			typeName: () => 'C',
			get: () => obj(leaf),
			let: () => {
				throw new VbaRuntimeError(451);
			},
			set: () => undefined,
			call: () => obj(leaf),
		};
		void letMember(cls, 'Item', [], vLng(3));
		expect(leaf.get('', [])).toEqual(vLng(3));
	});

	it('gives up after a bounded chain of default members that return themselves', () => {
		const self: { o?: VbaObject } = {};
		const loop = hostClass<null>({
			name: 'Loop',
			defaultMember: 'Me',
			members: { Me: { get: () => obj(self.o as VbaObject) } },
		})(null);
		self.o = loop;
		expect(failure(() => letMember(loop, '', [], vLng(1)))).toBe(383);
	});
});

describe('hostLet', () => {
	it('gives a host the value read once and reports what it keeps', () => {
		const leaf = obj(Leaf({ value: vLng(42) }));
		const target = Leaf({ value: vLng(0) });
		const kept: Value[] = [];
		void hostLet(target, 'Value', [], obj(Wrap({ inner: leaf })), (v) => kept.push(v));
		expect(target.get('', [])).toBe(leaf);
		expect(kept).toEqual([leaf]);
	});
});
