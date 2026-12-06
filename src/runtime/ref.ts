// ByRef reference cells ([MS-VBAL] 5.3.1.11): what a ByRef parameter points at. Both executors pass
// a `Ref` for a ByRef argument; the callee reads and writes through it. A property access or an
// expression passed ByRef is a temporary copy (writes do not reach the property), as in VBA.
// Every store copies an array or UDT value (copy.ts): executors never copy themselves.
import type { VbaArray } from './array';
import { letAs } from './coerce';
import { copyValue } from './copy';
import { DEFAULT_ENV, type VbaEnv } from './env';
import type { Udt } from './udt';
import { EMPTY, type Value } from './value';

/**
 * A ByRef reference ([MS-VBAL] 5.3.1.11): what a ByRef parameter points at. The callee reads and
 * writes through it; every store copies an array or UDT value.
 */
export interface Ref {
	/** Reads the current value. */
	get(): Value;
	/** Stores a value: Let-coerced to the cell's declared type, if it has one. */
	set(value: Value): void;
}

/**
 * A variable cell. With `vt` (a `VT.*` scalar type) stores are Let-coerced to it; without, an
 * array or UDT value is copied.
 */
export class Cell implements Ref {
	/** The stored value. Assigning it directly skips the coercion and copy `set` does. */
	value: Value;

	constructor(
		value: Value = EMPTY,
		/** The declared scalar type (a `VT.*` number) stores coerce to; undefined for Variant (named so a Cell never looks like a Value). */
		readonly declaredVt?: number,
		private readonly env: VbaEnv = DEFAULT_ENV,
	) {
		this.value = this.store(value);
	}

	private store(value: Value): Value {
		return this.declaredVt === undefined
			? copyValue(value)
			: letAs(this.declaredVt, value, this.env);
	}

	/** Reads the current value. */
	get(): Value {
		return this.value;
	}

	set(value: Value): void {
		this.value = this.store(value);
	}
}

/** A new variable cell, optionally of a declared scalar type. */
export const cell = (value: Value = EMPTY, vt?: number, env: VbaEnv = DEFAULT_ENV): Cell =>
	new Cell(value, vt, env);

/** A temporary for an expression or property passed ByRef: writes are kept but go nowhere else. */
export const tempRef = (value: Value): Cell => new Cell(value);

/** An array element. Indices are checked on every access (the array may be ReDimmed). */
export function elemRef(array: VbaArray, indices: readonly number[]): Ref {
	const at = [...indices];
	return {
		get: () => array.get(at),
		set: (value) => array.set(at, value),
	};
}

/** A field of a user-defined type value. */
export function fieldRef(udt: Udt, field: string): Ref {
	return {
		get: () => udt.get(field),
		set: (value) => udt.set(field, value),
	};
}

/**
 * A cell over a getter and setter the executor supplies (a module variable, a closure slot). The
 * setter receives a copy of an array or UDT value.
 */
export const refOf = (get: () => Value, set: (value: Value) => void): Ref => ({
	get,
	set: (value) => set(copyValue(value)),
});
