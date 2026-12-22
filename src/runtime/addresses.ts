// VarPtr, StrPtr and ObjPtr: opaque addresses from a made-up address space. A program may compare
// them, test them for zero and subtract the addresses of two elements of one array, which is what
// VBA code without DLL calls does with them. They say nothing about the machine's memory, and
// nothing can read or write through them.
import type { VbaArray } from './array';
import type { VbaObject } from './host';
import type { Udt } from './udt';
import { NULL_STR, VT, vLLng, type Value } from './value';

/** The first address given out; every address stays an exact JS number. */
const FIRST = 0x1_0000_0000;
const ALIGN = 16;

/** The bytes one array element or variable of a `VarType` takes in 64-bit Office. */
function sizeOf(vt: number): number {
	switch (vt) {
		case VT.Byte:
			return 1;
		case VT.Integer:
		case VT.Boolean:
			return 2;
		case VT.Long:
		case VT.Single:
			return 4;
		case VT.Variant:
			return 24;
		default:
			return 8;
	}
}

/**
 * The addresses one session gave out. The same storage always has the same address while it is
 * alive; two that are alive never overlap.
 */
export class AddressSpace {
	private next = FIRST;
	private readonly known = new WeakMap<object, number>();

	/** The address of `key`, taking `bytes` of the space on first use. */
	of(key: object, bytes = 24): number {
		let at = this.known.get(key);
		if (at === undefined) {
			at = this.next;
			this.next += Math.ceil(Math.max(bytes, 1) / ALIGN) * ALIGN + ALIGN;
			this.known.set(key, at);
		}
		return at;
	}

	/** The address of an element: elements follow each other in storage order. */
	element(array: VbaArray, indices: readonly number[]): number {
		const size = array.fixedStringLength ? array.fixedStringLength * 2 : sizeOf(array.elemVt);
		// ReDim replaces the element storage, so an address belongs to it, not to the variable.
		return this.of(array.data, array.data.length * size) + array.offset(indices) * size;
	}

	/** The address of a record's field. */
	field(record: Udt, index: number): number {
		return this.of(record, record.values.length * 24) + index * 24;
	}

	/** The address of an array's descriptor: 0 while a dynamic array has no storage. */
	array(array: VbaArray): Value {
		return vLLng(array.rank === 0 ? 0n : BigInt(this.of(array)));
	}

	/** `StrPtr(s)`: 0 for a null string (`vbNullString`, an unassigned variable), as in VBA. */
	string(value: Value): Value {
		return vLLng(value === NULL_STR ? 0n : BigInt(this.of(value)));
	}

	/** `ObjPtr(o)`: 0 for Nothing. */
	object(o: VbaObject | null): Value {
		return vLLng(o === null ? 0n : BigInt(this.of(o)));
	}
}
