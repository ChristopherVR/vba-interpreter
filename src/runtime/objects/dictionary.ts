// Scripting.Dictionary, the keyed collection `CreateObject("Scripting.Dictionary")` makes: Add,
// Exists, Item (the default member), Key, Items, Keys, Count, Remove, RemoveAll, CompareMode and
// HashVal, with For Each over the keys. Behaviour and error numbers follow what Excel shows
// through COM (conformance cases dict_*): 457 for a duplicate key, 32811 for a key Remove or Key
// cannot find, 5 for an array key or a CompareMode change once there are keys, 450 for an
// assignment to a read-only member. Reading Item with a key that is not there adds it with Empty.
import { scalar, toLng } from '../coerce';
import type { VbaEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import type { VbaObject } from '../host';
import { hostClass } from '../host-class';
import { counted, countsReferences, escape } from '../lifetime';
import type { VbaSession } from '../session';
import { arrayOf } from '../array';
import { EMPTY, given, vArr, vBool, vLng, type Value } from '../value';
import { readOnlyProperty as property } from './com-member';
import { DictionaryStore } from './dictionary-store';

/** An argument that must be there (a missing one is error 450, as through COM). */
function arg(args: readonly Value[], i: number): Value {
	const v = args[i];
	if (v === undefined || !given(v)) throw new VbaRuntimeError(450);
	return v;
}

/** The keys or items as a 0-based Variant array; objects in it are no longer counted. */
function list(self: DictionaryStore, pick: 'key' | 'item'): Value {
	const values = self.entries().map((e) => e[pick]);
	for (const v of values) escape(v);
	return vArr(arrayOf(values, 0, self.env));
}

const done: Value = EMPTY;

const makeDictionary = hostClass<DictionaryStore>({
	name: 'Dictionary',
	defaultMember: 'Item',
	members: {
		Add: {
			params: ['Key', 'Item'],
			required: 2,
			call(self, args) {
				self.add(arg(args, 0), arg(args, 1));
				return done;
			},
		},
		CompareMode: {
			get: (self) => vLng(self.mode),
			let(self, _args, value) {
				self.setMode(toLng(scalar(value), self.env));
			},
		},
		Count: property((self) => vLng(self.count)),
		Exists: {
			params: ['Key'],
			required: 1,
			get: (self, args) => vBool(self.find(arg(args, 0)) !== undefined),
		},
		HashVal: {
			params: ['Key'],
			required: 1,
			get: (self, args) => vLng(self.hash(arg(args, 0))),
		},
		Item: {
			params: ['Key'],
			required: 1,
			get: (self, args) => self.item(arg(args, 0)),
			let(self, args, value) {
				self.setItem(arg(args, 0), value);
			},
			set(self, args, value) {
				self.setItem(arg(args, 0), value);
			},
		},
		Items: property((self) => list(self, 'item')),
		Key: {
			// Write-only: reading it is error 438 in Office.
			get: () => {
				throw new VbaRuntimeError(438);
			},
			let(self, args, value) {
				self.rename(arg(args, 0), value);
			},
		},
		Keys: property((self) => list(self, 'key')),
		Remove: {
			params: ['Key'],
			required: 1,
			call(self, args) {
				self.remove(arg(args, 0));
				return done;
			},
		},
		RemoveAll: {
			params: [],
			call(self) {
				self.removeAll();
				return done;
			},
		},
	},
	enumerate: (self) => self.enumerate(),
});

/** The object behind a new dictionary, for hosts that build their own. */
export function dictionaryObject(env: VbaEnv): VbaObject {
	const store = new DictionaryStore(env);
	const o = makeDictionary(store);
	return counted(
		countsReferences(
			Object.assign(o, {
				retain: () => store.retain(),
				release: () => store.release(),
				escape: () => store.escape(),
			}),
		),
	);
}

/** `CreateObject("Scripting.Dictionary")`. */
export const createDictionary = (session: VbaSession): VbaObject => dictionaryObject(session);
