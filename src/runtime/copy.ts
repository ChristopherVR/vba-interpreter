// Value semantics of assignment ([MS-VBAL] 5.4.3.8): arrays and UDTs are copied, everything else
// (scalars, strings, object references) is immutable or shared by design.
//
// The copy-on-assign rule: the STORES copy, executors never do. Every place a value is stored
// (Cell and cell(), refOf's setter, VbaArray.set and set1, Udt.set, Collection.Add, arrayOf and
// assignArray) passes it through `copyValue`, so `b = a` followed by `a(0) = 2` leaves b alone
// whatever path the executor took. Reads return the stored value itself.
import type { Value } from './value';

/** A container a copy walks: an array's elements or a UDT's fields. */
export interface CopySlots {
	/** A new container of the same shape whose slots are the same values (not yet copied). */
	shallowCopy(): CopySlots;
	/** The stored values, writable in place. */
	readonly slots: Value[];
}

const isContainer = (v: Value): v is Value & { v: CopySlots } => v.vt === 8192 || v.vt === 36;

/**
 * The value an assignment stores: arrays and UDTs deep-copied, scalars and objects as they are.
 * Iterative, so any nesting depth is copied without exhausting the stack, and a container reached
 * twice (or through itself) is copied once.
 */
export function copyValue(v: Value): Value {
	if (!isContainer(v)) return v;
	const seen = new Map<CopySlots, Value>();
	const clone = (x: Value & { v: CopySlots }): Value => {
		const copy = { vt: x.vt, v: x.v.shallowCopy() } as Value;
		seen.set(x.v, copy);
		pending.push(copy as Value & { v: CopySlots });
		return copy;
	};
	const pending: (Value & { v: CopySlots })[] = [];
	const root = clone(v);
	for (let c = pending.pop(); c; c = pending.pop()) {
		const slots = c.v.slots;
		for (let i = 0; i < slots.length; i++) {
			const e = slots[i] as Value;
			if (isContainer(e)) slots[i] = seen.get(e.v) ?? clone(e);
		}
	}
	return root;
}
