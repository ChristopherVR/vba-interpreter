// ByRef reference cells ([MS-VBAL] 5.3.1.11): what a ByRef parameter points at. Both executors pass
// a `Ref` for a ByRef argument; the callee reads and writes through it. A property access or an
// expression passed ByRef is a temporary copy (writes do not reach the property), as in VBA.
import type { VbaArray } from './array';
import { letAs } from './coerce';
import type { VbaLocale } from './locale';
import type { Udt } from './udt';
import { EMPTY, type Value } from './value';

export interface Ref {
	get(): Value;
	/** Stores a value: Let-coerced to the cell's declared type, if it has one. */
	set(value: Value): void;
}

/** A variable cell. With `vt` (a `VT.*` scalar type) stores are Let-coerced to it. */
export class Cell implements Ref {
	constructor(
		public value: Value = EMPTY,
		readonly vt?: number,
		private readonly loc?: VbaLocale,
	) {}

	get(): Value {
		return this.value;
	}

	set(value: Value): void {
		this.value = this.vt === undefined ? value : letAs(this.vt, value, this.loc);
	}
}

/** A new variable cell, optionally of a declared scalar type. */
export const cell = (value: Value = EMPTY, vt?: number, loc?: VbaLocale): Cell =>
	new Cell(vt === undefined ? value : letAs(vt, value, loc), vt, loc);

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

/** A cell over a getter and setter the executor supplies (a module variable, a closure slot). */
export const refOf = (get: () => Value, set: (value: Value) => void): Ref => ({ get, set });
