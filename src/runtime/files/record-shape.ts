// The shape of a Get/Put variable and the sizes of the scalars a record holds, which writing
// (binary.ts) and reading (record-read.ts) share.
import type { UdtField } from '../udt';

/** What the executor knows of a Get/Put variable beyond its value. */
export interface RecordShape {
	/** Declared As Variant (or untyped): the VarType is written too. */
	readonly variant: boolean;
	/** `String * n`. */
	readonly fixedLength?: number;
}

export const SCALAR_BYTES: Readonly<Record<number, number>> = {
	2: 2,
	3: 4,
	4: 4,
	5: 8,
	6: 8,
	7: 8,
	10: 4,
	11: 2,
	17: 1,
	20: 8,
};

/** How a field of a user-defined type is laid out. */
export const fieldShape = (f: UdtField): RecordShape => ({
	variant: f.vt === 12,
	...(f.fixedLength !== undefined ? { fixedLength: f.fixedLength } : {}),
});
