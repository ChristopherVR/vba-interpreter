// The shape of a Get/Put variable and the sizes of the scalars a record holds, which writing
// (binary.ts) and reading (record-read.ts) share.
import type { VbaArray } from '../array';
import type { UdtField } from '../udt';

/** What the executor knows of a Get/Put variable beyond its value. */
export interface RecordShape {
	/** Declared As Variant (or untyped): the VarType is written too. */
	readonly variant: boolean;
	/** `String * n`. */
	readonly fixedLength?: number;
}

export { SCALAR_BYTES } from '../scalar-bytes';

/** How a field of a user-defined type is laid out. */
export const fieldShape = (f: UdtField): RecordShape => ({
	variant: f.vt === 12,
	...(f.fixedLength !== undefined ? { fixedLength: f.fixedLength } : {}),
});

// Get/Put: only Random records and UDT fields describe dynamic array bounds.
// Top-level Binary transfers use the caller's existing dimensions.
export const hasArrayDescriptor = (a: VbaArray, top: boolean, binary: boolean): boolean =>
	!a.fixed && !(top && binary);

/** Variants inside arrays inside Variants, at most: a file cannot nest deeper than the stack. */
export const MAX_NESTING = 64;

/** The fixed width belongs to each element, independently of the array bounds. */
export const elementShape = (a: VbaArray): RecordShape => ({
	variant: a.elemVt === 12,
	...(a.fixedStringLength !== undefined ? { fixedLength: a.fixedStringLength } : {}),
});
