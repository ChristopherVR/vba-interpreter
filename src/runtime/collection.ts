// VBA's Collection class ([MS-VBAL] 6.1.3.1): an ordered list with optional string keys. Keys
// match as Option Compare Text strings do (text-collate.ts): case, width and "ß"/"ss" are ignored,
// accents are not. Item is the default member; For Each visits the items in order. Errors follow
// VBA: 457 duplicate key, 13 a key that is not a string, 5 an unknown key or any index of an empty
// collection, 9 an index out of range. Add stores a copy of an array or UDT item (copy.ts). It is a
// CountingStore: it counts its object items' references, Remove releases one, and dropping the
// Collection itself releases them all.
import { scalar, toLng } from './coerce';
import { copyValue } from './copy';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { hostClass } from './host-class';
import { CountingStore, countingObject } from './counting-store';
import type { VbaObject } from './host';
import { ownObject } from './settled-arguments';
import { textKey } from './text-collate';
import { given, MISSING, vLng, vObj, type Value } from './value';

interface Entry {
	readonly key: string | undefined;
	readonly value: Value;
}

/**
 * The state behind one VBA `Collection` object ([MS-VBAL] 6.1.3.1): an ordered list of items
 * with optional string keys. Keys match as `Option Compare Text` strings do. Errors follow VBA:
 * 457 for a duplicate key, 13 for a key that is not a String, 5 for an unknown key or any index
 * of an empty collection, 9 for an index out of range, 7 past the item limit.
 */
export class CollectionState extends CountingStore {
	/** The items in order, after `first` empty places that let the front change without a move. */
	private readonly list: (Entry | undefined)[] = [];
	private first = 0;
	/** Someone has `entries`: from then on the list has no empty places. */
	private shared = false;
	/** The keyed entries, by their text-compare key. */
	readonly keys = new Map<string, Entry>();
	/** Active For Each cursors, kept live as entries are added or removed. */
	private readonly cursors = new Set<{ next: Entry | null }>();

	/** @param env the environment for index conversion and the item limit. */
	constructor(readonly env: VbaEnv = DEFAULT_ENV) {
		super();
	}

	/** The items in order, each with its key (if any). */
	get entries(): Entry[] {
		this.shared = true;
		this.pack();
		return this.list as Entry[];
	}

	/** The number of items. */
	get size(): number {
		return this.list.length - this.first;
	}

	protected *held(): Iterable<Value> {
		for (let at = 0; at < this.size; at++) yield this.at(at).value;
	}

	private at(position: number): Entry {
		return this.list[this.first + position] as Entry;
	}

	/** Drops the empty places at the front. */
	private pack(): void {
		if (this.first > 0) this.list.splice(0, this.first);
		this.first = 0;
	}

	/** The 0-based position of an entry, or -1. The ends are found without a search. */
	private positionOf(entry: Entry): number {
		if (this.list.at(-1) === entry) return this.size - 1;
		const i = this.list.indexOf(entry, this.first);
		return i < 0 ? -1 : i - this.first;
	}

	private insert(at: number, entry: Entry): void {
		if (at === this.size) this.list.push(entry);
		else if (at === 0 && !this.shared) {
			if (this.first === 0) this.makeRoom();
			this.list[--this.first] = entry;
		} else this.list.splice(this.first + at, 0, entry);
	}

	/** Leaves empty places at the front, half as many as there are items: `Before:=1` in a loop. */
	private makeRoom(): void {
		const { length } = this.list;
		this.first = Math.ceil(length / 2);
		for (let i = 0; i < this.first; i++) this.list.push(undefined);
		this.list.copyWithin(this.first, 0, length);
		this.list.fill(undefined, 0, this.first);
	}

	/** Takes out the entry at a position. A queue (`Remove 1` in a loop) moves few entries. */
	private take(at: number): Entry {
		const entry = this.at(at);
		if (at === this.size - 1) this.list.pop();
		else if (at > 0 || this.shared) this.list.splice(this.first + at, 1);
		else {
			this.list[this.first++] = undefined;
			// Moving the rest costs no more than the removals that emptied this half.
			if (this.first * 2 >= this.list.length) this.pack();
		}
		return entry;
	}

	/** The entry a key names (error 5 when there is none). */
	private keyed(key: string): Entry {
		const entry = this.keys.get(textKey(key));
		if (!entry) throw new VbaRuntimeError(5);
		return entry;
	}

	/** The 0-based position an Index argument names (a number, or a key string). */
	position(index: Value, missing: number): number {
		const v = scalar(index);
		if (v.vt === 8) return this.positionOf(this.keyed(v.v));
		if (v.vt === 1 || v.vt === 0) throw new VbaRuntimeError(5);
		const n = toLng(v, this.env);
		// An empty collection answers 5 for any index; otherwise an index out of range is 9.
		if (this.size === 0) throw new VbaRuntimeError(5);
		if (n < 1 || n > this.size) throw new VbaRuntimeError(missing);
		return n - 1;
	}

	/**
	 * `Collection.Add item, [key], [before], [after]`: stores a copy of an array or UDT item.
	 * Giving both `before` and `after` raises error 5.
	 */
	add(item: Value, key?: Value, before?: Value, after?: Value): void {
		if (this.size >= this.env.limits.maxCollectionItems) throw new VbaRuntimeError(7);
		let k: string | undefined;
		let folded = '';
		if (given(key)) {
			const kv = scalar(key);
			if (kv.vt !== 8) throw new VbaRuntimeError(13);
			k = kv.v;
			folded = textKey(k);
			if (this.keys.has(folded)) throw new VbaRuntimeError(457);
		}
		if (given(before) && given(after)) throw new VbaRuntimeError(5);
		let at = this.size;
		if (given(before)) at = this.position(before, 9);
		else if (given(after)) at = this.position(after, 9) + 1;
		const entry: Entry = { key: k, value: copyValue(item) };
		this.hold(entry.value);
		this.insert(at, entry);
		if (k !== undefined) this.keys.set(folded, entry);
	}

	/** The item an index names; a key is found without scanning. */
	item(index: Value): Value {
		const v = scalar(index);
		if (v.vt === 8) return this.keyed(v.v).value;
		return this.at(this.position(v, 9)).value;
	}

	/** `Collection.Remove index`: by 1-based position or by key. */
	remove(index: Value): void {
		const at = this.position(index, 9);
		const entry = this.take(at);
		if (this.cursors.size > 0) {
			const next = this.at(at) ?? null;
			for (const cursor of this.cursors) if (cursor.next === entry) cursor.next = next;
		}
		if (entry.key !== undefined) this.keys.delete(textKey(entry.key));
		this.letGo(entry.value);
	}

	/** Live For Each enumeration matching Excel's next-entry cursor semantics. */
	*enumerate(): Iterable<Value> {
		const cursor: { next: Entry | null } = { next: this.at(0) ?? null };
		this.cursors.add(cursor);
		try {
			// Where the next entry is unless one before it was added or removed: only then search.
			for (let at = 0; cursor.next !== null; at++) {
				const cur = cursor.next;
				// Removing the entry just visited, the usual change, moves it one place.
				if (this.at(at) !== cur)
					at = at > 0 && this.at(at - 1) === cur ? at - 1 : this.positionOf(cur);
				cursor.next = at >= 0 ? (this.at(at + 1) ?? null) : null;
				yield cur.value;
			}
		} finally {
			this.cursors.delete(cursor);
		}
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
			required: 1,
			call(self, args) {
				// `c.Add , "k"` stores the Missing value itself (observed in Office).
				self.add(args[0] ?? MISSING, args[1], args[2], args[3]);
				return { vt: 0 };
			},
		},
		Count: { get: (self) => vLng(self.size) },
		Item: {
			params: ['Index'],
			required: 1,
			get: (self, args) => self.item(arg(args, 0)),
			// `c(1) = 5`: Office looks the item up (error 5 or 9), then raises 424; `c = 5` and
			// `Set c(1) = x` raise 438.
			let: (self, args) => {
				if (args.length === 0) throw new VbaRuntimeError(438);
				self.item(arg(args, 0));
				throw new VbaRuntimeError(424);
			},
			set: () => {
				throw new VbaRuntimeError(438);
			},
		},
		Remove: {
			params: ['Index'],
			required: 1,
			call(self, args) {
				self.remove(arg(args, 0));
				return { vt: 0 };
			},
		},
	},
	enumerate: (self) => self.enumerate(),
});

/** `New Collection`. */
export function newCollection(env: VbaEnv = DEFAULT_ENV): Value {
	return vObj(collectionObject(env));
}

/** The object of a new Collection, for hosts that build their own. */
export function collectionObject(env: VbaEnv = DEFAULT_ENV): VbaObject {
	const state = new CollectionState(env);
	return ownObject(countingObject(makeCollection(state), state), 'collection');
}
