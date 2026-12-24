import { describe, expect, it } from 'vitest';
import { collectionObject, CollectionState } from './collection';
import { settleMember, type MemberArguments } from './settled-arguments';
import { collationKey, textKey } from './text-collate';
import { vLng, vStr, type Value } from './value';

const numbers = (values: Iterable<Value>): unknown[] =>
	[...values].map((v) => (v as { v: unknown }).v);

/** A fixed sequence of pseudo-random whole numbers below `n`. */
function sequence(seed: number): (n: number) => number {
	let state = seed;
	return (n) => {
		state = (Math.imul(state, 1103515245) + 12345) >>> 0;
		return (state >>> 8) % n;
	};
}

/** The same changes on a CollectionState and on a plain array; `look` reads between them. */
function compareWithArray(seed: number, look?: (state: CollectionState) => void): void {
	const next = sequence(seed);
	const state = new CollectionState();
	const model: { key: string; value: number }[] = [];
	const cursor = state.enumerate()[Symbol.iterator]();
	for (let i = 0; i < 3000; i++) {
		const n = model.length;
		// It grows and shrinks in turn, so it is empty now and then.
		const grows = next(10) < (i % 600 < 300 ? 7 : 3);
		if (grows || n === 0) {
			const entry = { key: `Key${i}`, value: i };
			const how = next(4);
			const at = how === 0 ? 0 : how === 1 && n > 0 ? next(n) : n;
			if (at < n) state.add(vLng(i), vStr(entry.key), vLng(at + 1));
			else state.add(vLng(i), vStr(entry.key));
			model.splice(at, 0, entry);
		} else {
			const how = next(4);
			const at = how < 2 ? 0 : how === 2 ? n - 1 : next(n);
			const { key } = model[at] as { key: string };
			state.remove(next(2) === 0 ? vLng(at + 1) : vStr(key.toUpperCase()));
			model.splice(at, 1);
			expect(() => state.item(vStr(key))).toThrow();
		}
		if (i === 100) cursor.next();
		if (i % 50 === 0) look?.(state);
		expect(state.size).toBe(model.length);
		if (model.length === 0) continue;
		const at = next(model.length);
		const expected = model[at] as { key: string; value: number };
		expect(state.item(vLng(at + 1))).toEqual(vLng(expected.value));
		expect(state.item(vStr(expected.key))).toEqual(vLng(expected.value));
		if (i % 25 === 0) expect(numbers(state.enumerate())).toEqual(model.map((e) => e.value));
	}
	expect(state.entries.map((e) => e.key)).toEqual(model.map((e) => e.key));
}

describe('Collection', () => {
	it('keeps its order through changes at the front, the end and between', () => {
		for (const seed of [1, 2, 3]) compareWithArray(seed);
	});

	it('gives the same list of entries before and after a change', () => {
		let first: unknown;
		compareWithArray(4, (state) => {
			first ??= state.entries;
			expect(state.entries).toBe(first);
			expect(state.entries).toHaveLength(state.size);
			expect(state.entries.every((e) => e !== undefined)).toBe(true);
		});
	});

	it('goes on with the next item when the loop removes the one it visits', () => {
		const state = new CollectionState();
		for (let i = 1; i <= 100; i++) state.add(vLng(i), vStr(`k${i}`));
		const seen: unknown[] = [];
		for (const v of state.enumerate()) {
			const n = (v as { v: number }).v;
			seen.push(n);
			if (n % 3 === 0) state.remove(vStr(`k${n}`));
			if (n === 50) state.remove(vLng(1));
			// The next one goes: the one after it follows.
			if (n === 70) state.remove(vStr('k71'));
		}
		expect(seen).toEqual(Array.from({ length: 100 }, (_, i) => i + 1).filter((n) => n !== 71));
	});

	it('takes time in proportion to its size at both ends', () => {
		const state = new CollectionState();
		const n = 100_000;
		for (let i = 0; i < n; i++) state.add(vLng(i), vStr(`k${i}`));
		for (let i = 0; i < n; i++) {
			state.add(vLng(i));
			state.remove(vLng(1));
		}
		for (let i = 0; i < n; i++) state.add(vLng(i), undefined, vLng(1));
		for (let i = 0; i < 2 * n; i++) state.remove(vLng(1));
		expect(state.size).toBe(0);
	});
});

describe('textKey', () => {
	it('gives plain ASCII the key its collation has', () => {
		for (let u = 0; u < 0x80; u++) {
			const s = `A${String.fromCharCode(u)}z`;
			const k = collationKey(s);
			const special = k.special.map(([p, w]) => `${p}:${w};`).join('');
			expect(textKey(s)).toBe(`${k.primary}\u0000\u0000${special}`);
		}
	});
});

describe('settleMember', () => {
	const collection = collectionObject();
	const asked: Value = { vt: 9, v: { ...collectionObject(), get: () => vLng(2) } };
	const settle = (member: string, args: Value[]): MemberArguments => {
		const settled = settleMember(collection, member, { args, named: undefined }, () => true);
		if (settled instanceof Promise) throw new Error('nothing here answers later');
		return settled;
	};

	it('leaves plain values and the Item of Add as they are', () => {
		const plain = [vLng(1), vStr('k')];
		expect(settle('Item', plain)).toMatchObject({ args: plain });
		const stored = settle('ADD', [asked, vStr('k')]);
		expect(stored.args[0]).toBe(asked);
	});

	it('reads the default member of an index and of the other arguments of Add', () => {
		const read = settle('Item', [asked]);
		expect(read.args[0]).not.toBe(asked);
		const added = settle('Add', [asked, asked]);
		expect(added.args[0]).toBe(asked);
		expect(added.args[1]).not.toBe(asked);
	});
});
