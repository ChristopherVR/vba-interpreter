// `c(1) = 5` and `Set c(1) = o` on a Collection. An item that is an object takes the value through
// its default member; for any other the error depends on how the Collection was reached
// (conformance case collection_stores).
import { VbaRuntimeError, type Ref, type Value, type VbaObject } from '../../runtime/index';
import { andThen, type MaybeValue } from '../async';
import type { RunContext } from '../run-context';
import { member } from './members';

/** Declared as a Collection, declared as Object (or found in a member), or in a Variant. */
export type CollectionReach = 'early' | 'object' | 'variant';

export const isCollection = (o: VbaObject): boolean => o.typeName() === 'Collection';

export function storeItem(
	o: VbaObject,
	access: 'let' | 'set',
	refs: readonly (Ref | null)[],
	value: Value,
	run: RunContext,
	reach: CollectionReach,
): MaybeValue {
	const early = reach === 'early';
	if (access === 'set') throw new VbaRuntimeError(early || value.vt !== 9 ? 424 : 438);
	if (reach === 'variant') throw new VbaRuntimeError(438);
	return andThen(member(o, 'Item', 'get', refs, undefined, run), (item) => {
		if (item.vt !== 9) throw new VbaRuntimeError(early ? 424 : 451);
		if (item.v === null) throw new VbaRuntimeError(early ? 91 : 438);
		return member(item.v, '', 'let', [], undefined, run, value);
	});
}
