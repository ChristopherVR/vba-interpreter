// The state of one Scripting.Dictionary: its entries in insertion order (a linked list, so For
// Each can run while the program adds and removes), filed by key identity (dictionary-keys.ts).
//
// It counts the references it holds (lifetime.ts): keys and items that are objects are retained
// while the dictionary is alive and released when the program removes them, and when the last
// reference to the dictionary itself goes, it releases everything it holds, so Class_Terminate
// runs when it does in Office (conformance case dict_terminate). A dictionary that comes back to
// life within the same statement (a function's result on its way to a variable) takes its
// references back before any Terminate runs.
import { copyValue } from '../copy';
import { chargeWork, type VbaEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import { release, retain, type Counted } from '../lifetime';
import { EMPTY, type Value } from '../value';
import {
	EMPTY_SLOT,
	EMPTY_TEXT_SLOT,
	hashKey,
	keyInfo,
	singleOf,
	ZERO_SLOT,
	type KeyInfo,
} from './dictionary-keys';

interface Entry {
	key: Value;
	item: Value;
	info: KeyInfo;
	readonly seq: number;
	prev: Entry | null;
	/** Kept when the entry is removed, so an enumeration standing on it can walk on. */
	next: Entry | null;
	removed: boolean;
}

/** Error 32811, what Office raises for a key Remove or Key cannot find. */
const notFound = (): never => {
	throw new VbaRuntimeError(32811);
};

export class DictionaryStore implements Counted {
	/** The CompareMode: 0 binary, 1 text, 2 database, higher numbers text (a locale id). */
	mode = 0;
	count = 0;
	private head: Entry | null = null;
	private tail: Entry | null = null;
	private seq = 0;
	private readonly slots = new Map<unknown, Entry>();
	/** Number keys that take part in the Single comparison, by their Single value. */
	private readonly singles = new Map<number, Entry[]>();
	private refs = 0;
	private escaped = false;
	/** True while nothing references the dictionary: it holds no references then. */
	private dropped = false;
	private readonly objectIds = new WeakMap<object, number>();

	constructor(readonly env: VbaEnv) {}

	private info(key: Value): KeyInfo {
		return keyInfo(key, this.mode, this.env);
	}

	/** The entry a key names, or undefined: the newest of the entries it equals. */
	find(key: Value): Entry | undefined {
		return this.lookup(this.info(key));
	}

	private lookup(info: KeyInfo): Entry | undefined {
		let best = this.slots.get(info.slot);
		const consider = (e: Entry | undefined): void => {
			if (e && (!best || e.seq > best.seq)) best = e;
		};
		if (info.slot === EMPTY_SLOT) {
			consider(this.slots.get(EMPTY_TEXT_SLOT));
			consider(this.slots.get(ZERO_SLOT));
		} else if (info.slot === EMPTY_TEXT_SLOT || info.slot === ZERO_SLOT) {
			consider(this.slots.get(EMPTY_SLOT));
		}
		const num = info.num;
		if (num && num.kind !== 'exact') {
			const others = this.singles.get(singleOf(num.value)) ?? [];
			chargeWork(this.env, others.length);
			// A Single equals the float keys of its value, a float key the Single one.
			for (const e of others)
				if ((e.info.num?.kind === 'single') !== (num.kind === 'single')) consider(e);
		}
		return best;
	}

	private hold(v: Value): void {
		if (!this.dropped) retain(v);
	}

	private letGo(v: Value): void {
		if (!this.dropped) release(v);
	}

	/** Files a new entry at the end. */
	private insert(key: Value, info: KeyInfo, item: Value): Entry {
		if (this.count >= this.env.limits.maxCollectionItems) throw new VbaRuntimeError(7);
		const e: Entry = {
			key,
			item: copyValue(item),
			info,
			seq: this.seq++,
			prev: this.tail,
			next: null,
			removed: false,
		};
		if (this.tail) this.tail.next = e;
		else this.head = e;
		this.tail = e;
		this.file(e);
		this.count++;
		this.hold(e.key);
		this.hold(e.item);
		return e;
	}

	private file(e: Entry): void {
		this.slots.set(e.info.slot, e);
		const num = e.info.num;
		if (num && num.kind !== 'exact') {
			const s = singleOf(num.value);
			const list = this.singles.get(s);
			if (list) list.push(e);
			else this.singles.set(s, [e]);
		}
	}

	private unfile(e: Entry): void {
		this.slots.delete(e.info.slot);
		const num = e.info.num;
		if (num && num.kind !== 'exact') {
			const s = singleOf(num.value);
			const list = this.singles.get(s) ?? [];
			chargeWork(this.env, list.length);
			const at = list.indexOf(e);
			if (at >= 0) list.splice(at, 1);
			if (list.length === 0) this.singles.delete(s);
		}
	}

	/** `Add key, item`: error 457 when the key is there. */
	add(key: Value, item: Value): void {
		const info = this.info(key);
		if (this.lookup(info)) throw new VbaRuntimeError(457);
		this.insert(key, info, item);
	}

	/** `Item(key)`: a key that is not there is added with the value Empty, as Office does. */
	item(key: Value): Value {
		const info = this.info(key);
		return (this.lookup(info) ?? this.insert(key, info, EMPTY)).item;
	}

	/** `Item(key) = value` and `Set Item(key) = object`: replaces the item or adds the key. */
	setItem(key: Value, value: Value): void {
		const info = this.info(key);
		const e = this.lookup(info);
		if (!e) {
			this.insert(key, info, value);
			return;
		}
		const old = e.item;
		e.item = copyValue(value);
		this.hold(e.item);
		this.letGo(old);
	}

	/** `Remove key`: error 32811 when it is not there. */
	remove(key: Value): void {
		const e = this.find(key) ?? notFound();
		this.unlink(e);
		this.letGo(e.key);
		this.letGo(e.item);
	}

	private unlink(e: Entry): void {
		e.removed = true;
		if (e.prev) e.prev.next = e.next;
		else this.head = e.next;
		if (e.next) e.next.prev = e.prev;
		else this.tail = e.prev;
		this.unfile(e);
		this.count--;
	}

	/** `RemoveAll`. */
	removeAll(): void {
		const all = this.entries();
		for (const e of all) e.removed = true;
		this.head = this.tail = null;
		this.slots.clear();
		this.singles.clear();
		this.count = 0;
		for (const e of all) {
			this.letGo(e.key);
			this.letGo(e.item);
		}
	}

	/** `Key(old) = new`: 32811 when `old` is not there, 457 when `new` names another entry. */
	rename(oldKey: Value, newKey: Value): void {
		const e = this.find(oldKey) ?? notFound();
		const info = this.info(newKey);
		const clash = this.lookup(info);
		if (clash && clash !== e) throw new VbaRuntimeError(457);
		this.unfile(e);
		const old = e.key;
		e.key = newKey;
		e.info = info;
		this.file(e);
		this.hold(newKey);
		this.letGo(old);
	}

	/** `CompareMode = mode`: error 5 for a negative mode, or a change once there are keys. */
	setMode(mode: number): void {
		if (mode < 0 || (this.count > 0 && mode !== this.mode)) throw new VbaRuntimeError(5);
		this.mode = mode;
	}

	/** `HashVal(key)`. */
	hash(key: Value): number {
		return hashKey(key, this.mode, this.env, (o) => {
			let id = this.objectIds.get(o);
			if (id === undefined) {
				id = this.seq++;
				this.objectIds.set(o, id);
			}
			return id;
		});
	}

	/** The live entries in order. */
	entries(): Entry[] {
		const out: Entry[] = [];
		for (let e = this.head; e; e = e.next) out.push(e);
		return out;
	}

	/**
	 * `For Each key In dictionary`: the keys in order, live. Like Office, the cursor reads the
	 * entry after the current one before the loop body runs: a key added while the loop stands on
	 * the last entry is not visited, one added earlier is; removed entries are skipped.
	 */
	*enumerate(): Generator<Value, void, undefined> {
		let next = this.head;
		for (;;) {
			while (next?.removed) next = next.next;
			if (!next) return;
			const current = next;
			next = current.next;
			yield current.key;
		}
	}

	retain(): void {
		this.refs++;
		if (this.dropped) this.takeBack();
	}

	release(): void {
		if (this.refs > 0) this.refs--;
		if (this.refs > 0 || this.escaped || this.dropped) return;
		this.dropped = true;
		for (const e of this.entries()) {
			release(e.key);
			release(e.item);
		}
	}

	escape(): void {
		this.escaped = true;
		if (this.dropped) this.takeBack();
	}

	private takeBack(): void {
		this.dropped = false;
		for (const e of this.entries()) {
			retain(e.key);
			retain(e.item);
		}
	}
}
