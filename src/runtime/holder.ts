// What arrays and records share for Class_Terminate (lifetime.ts): each is owned by the places that
// store it (a variable, an element, a field, a Collection's item), and holds a reference to what is
// in it only while it is owned. The first owner retains the contents, the last one to go releases
// them, and a store in between retains the new value and releases the old. An array or record on
// its way from an expression to a variable has no owner and holds nothing, so an object in it that
// is held nowhere else ends with the statement unless the variable takes the array. Stores copy
// (copy.ts): a copy starts without an owner and the place that stores it retains it.
import { chargeWork, type VbaEnv } from './env';
import { escape, isHeld, release, retain, walk, type Counted } from './lifetime';
import type { Value } from './value';

export abstract class Holder implements Counted {
	private owners = 0;
	private escaped = false;
	/** No slot holds an object, array or record: nothing to walk until `put` stores one. */
	protected plain = false;

	abstract readonly env: VbaEnv;
	/** The stored values, in the order they are released. */
	abstract readonly slots: Value[];
	/** The slots when one of them can hold an object, else an empty list (nothing to walk). */
	protected abstract get contents(): readonly Value[];

	/** Whether every later store goes through `put`, so that `plain` can be relied on. */
	protected get tracked(): boolean {
		return true;
	}

	/** True while a place that counts its references holds this container. */
	get owned(): boolean {
		return this.owners > 0;
	}

	/** A place now holds the container: the first one makes it hold its contents. */
	retain(): void {
		if (this.owners++ === 0) this.each(retain);
	}

	/** A place no longer holds it: the last one releases its contents, in slot order. */
	release(): void {
		if (this.owners > 0 && --this.owners === 0) this.each(release);
	}

	/** A host may keep it: no object in it, now or stored later, is terminated. */
	escape(): void {
		if (this.escaped) return;
		this.escaped = true;
		this.each(escape);
	}

	/**
	 * Stores a value in a slot as it is, neither converted nor copied, keeping the count of what
	 * the container holds. The new value must not be shared with another place.
	 */
	put(index: number, value: Value): void {
		const { slots } = this;
		const old = slots[index];
		slots[index] = value;
		if (!isHeld(value) && !(old && isHeld(old))) return;
		if (this.plain && isHeld(value)) this.plain = false;
		if (this.escaped) escape(value);
		if (this.owners === 0) return;
		retain(value);
		if (old) release(old);
	}

	/** New slots (of a ReDim or Erase) from `from` on: records in them are owned like the rest. */
	protected adopt(values: readonly Value[], from = 0): void {
		if (this.owners === 0 && !this.escaped) return;
		const first = values[from];
		if (!first || !isHeld(first) || (first.vt === 36 && !first.v.type.holds)) return;
		this.plain = false;
		const added = from === 0 ? values : values.slice(from);
		if (this.escaped) walk(added, escape);
		if (this.owners > 0) walk(added, retain);
	}

	/** Slots that a ReDim or Erase dropped. */
	protected drop(values: readonly Value[]): void {
		if (this.owners > 0 && !this.plain) this.over(values, release);
	}

	private each(apply: (v: Value) => void): void {
		if (this.plain) return;
		const found = this.over(this.contents, apply);
		if (!found && this.tracked) this.plain = true;
	}

	/** Applies `apply` to what is counted among `values`; false when nothing is. */
	private over(values: readonly Value[], apply: (v: Value) => void): boolean {
		const n = values.length;
		let first = 0;
		for (; first < n; first++) {
			const { vt } = values[first] as Value;
			if (vt === 9 || vt === 8192 || vt === 36) break;
		}
		chargeWork(this.env, n);
		if (first === n) return false;
		walk(values, apply, first);
		return true;
	}
}
