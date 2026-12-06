// VBA's Collection class ([MS-VBAL] 6.1.3.1): an ordered list with optional, case-insensitive
// string keys. Item is the default member; For Each visits the items in order. Errors follow VBA:
// 457 duplicate key, 13 a key that is not a string, 5 an unknown key or any index of an empty
// collection, 9 an index out of range.
import { scalar, toLng } from './coerce';
import { VbaRuntimeError } from './errors';
import { hostClass } from './host-class';
import type { VbaObject } from './host';
import { DEFAULT_LIMITS, type VbaLimits } from './limits';
import { EN_US, type VbaLocale } from './locale';
import { given } from './session';
import { foldCase } from './text-util';
import { vLng, vObj, type Value } from './value';

interface Entry {
	readonly key: string | undefined;
	readonly value: Value;
}

export class CollectionState {
	readonly entries: Entry[] = [];
	readonly keys = new Map<string, Entry>();

	constructor(
		readonly limits: VbaLimits = DEFAULT_LIMITS,
		readonly locale: VbaLocale = EN_US,
	) {}

	/** The 0-based position an Index argument names (a number, or a key string). */
	position(index: Value, missing: number): number {
		const v = scalar(index);
		if (v.vt === 8) {
			const entry = this.keys.get(foldCase(v.v));
			if (!entry) throw new VbaRuntimeError(5);
			return this.entries.indexOf(entry);
		}
		if (v.vt === 1 || v.vt === 0) throw new VbaRuntimeError(5);
		const n = toLng(v, this.locale);
		// An empty collection answers 5 for any index; otherwise an index out of range is 9.
		if (this.entries.length === 0) throw new VbaRuntimeError(5);
		if (n < 1 || n > this.entries.length) throw new VbaRuntimeError(missing);
		return n - 1;
	}

	add(item: Value, key?: Value, before?: Value, after?: Value): void {
		if (this.entries.length >= this.limits.maxCollectionItems) throw new VbaRuntimeError(7);
		let k: string | undefined;
		if (given(key)) {
			const kv = scalar(key);
			if (kv.vt !== 8) throw new VbaRuntimeError(13);
			k = kv.v;
			if (this.keys.has(foldCase(k))) throw new VbaRuntimeError(457);
		}
		if (given(before) && given(after)) throw new VbaRuntimeError(5);
		let at = this.entries.length;
		if (given(before)) at = this.position(before, 9);
		else if (given(after)) at = this.position(after, 9) + 1;
		const entry: Entry = { key: k, value: item };
		this.entries.splice(at, 0, entry);
		if (k !== undefined) this.keys.set(foldCase(k), entry);
	}

	item(index: Value): Value {
		return (this.entries[this.position(index, 9)] as Entry).value;
	}

	remove(index: Value): void {
		const at = this.position(index, 9);
		const [entry] = this.entries.splice(at, 1);
		if (entry?.key !== undefined) this.keys.delete(foldCase(entry.key));
	}
}

const arg = (args: readonly Value[], i: number): Value => {
	const v = args[i];
	if (!given(v)) throw new VbaRuntimeError(449);
	return v;
};

const makeCollection = hostClass<CollectionState>({
	name: 'Collection',
	defaultMember: 'Item',
	members: {
		Add: {
			params: ['Item', 'Key', 'Before', 'After'],
			call(self, args) {
				self.add(arg(args, 0), args[1], args[2], args[3]);
				return { vt: 0 };
			},
		},
		Count: { get: (self) => vLng(self.entries.length) },
		Item: { params: ['Index'], get: (self, args) => self.item(arg(args, 0)) },
		Remove: {
			params: ['Index'],
			call(self, args) {
				self.remove(arg(args, 0));
				return { vt: 0 };
			},
		},
	},
	// A snapshot, so removing items inside the loop does not skip any.
	enumerate: (self) => self.entries.map((e) => e.value),
});

/** `New Collection`. */
export function newCollection(limits?: VbaLimits, locale?: VbaLocale): Value {
	return vObj(makeCollection(new CollectionState(limits, locale)));
}

/** The object of a new Collection, for hosts that build their own. */
export const collectionObject = (limits?: VbaLimits, locale?: VbaLocale): VbaObject =>
	makeCollection(new CollectionState(limits, locale));
