// VBA arrays ([MS-VBAL] 2.1.1, 5.4.3.3): any rank, arbitrary lower bounds, fixed or resizable,
// typed or Variant elements. Elements are stored column-major (the first index varies fastest),
// which is the order `For Each` visits them in.
import { letAs } from './coerce';
import { copyValue, type CopySlots } from './copy';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { roundEven } from './fixed';
import { escape, release, retain } from './lifetime';
import { checkArraySize } from './limits';
import {
	EMPTY,
	EMPTY_STR,
	FALSE,
	NOTHING,
	VT,
	vByte,
	vCur,
	vDate,
	vDbl,
	vDec,
	vInt,
	vLLng,
	vLng,
	vSng,
	type Value,
} from './value';

/** The bounds of one array dimension, both inclusive (`Dim a(lo To hi)`). */
export interface Bound {
	/** The lower bound (`LBound`). */
	readonly lo: number;
	/** The upper bound (`UBound`); `lo - 1` for an empty dimension. */
	readonly hi: number;
}

/** The value a fresh element of a declared type holds. */
export function defaultFor(vt: number): Value {
	switch (vt) {
		case VT.Integer:
			return vInt(0);
		case VT.Long:
			return vLng(0);
		case VT.Byte:
			return vByte(0);
		case VT.LongLong:
			return vLLng(0n);
		case VT.Single:
			return vSng(0);
		case VT.Double:
			return vDbl(0);
		case VT.Currency:
			return vCur(0n);
		case VT.Decimal:
			return vDec(0n);
		case VT.Date:
			return vDate(0);
		case VT.String:
			return EMPTY_STR;
		case VT.Boolean:
			return FALSE;
		case VT.Object:
			return NOTHING;
		default:
			return EMPTY;
	}
}

/** Options for a new {@link VbaArray}. */
export interface ArrayOptions {
	/** Declared with bounds (`Dim a(3)`): cannot be ReDimmed or Erased to nothing. */
	readonly fixed?: boolean;
	/** Builds a fresh element (UDT element types). Defaults to `defaultFor(elemVt)`. */
	readonly init?: () => Value;
	/** Regional settings for element coercion and the size limits. */
	readonly env?: VbaEnv;
	/**
	 * Count the references the elements hold (lifetime.ts): storing retains the new object and
	 * releases the old one, Erase and ReDim release what they drop, `releaseAll` releases every
	 * element when the variable holding the array goes. Without it, executors escape stored objects.
	 */
	readonly counting?: boolean;
}

const int32 = (n: number): number => {
	if (!Number.isInteger(n) || n < -2_147_483_648 || n > 2_147_483_647) throw new VbaRuntimeError(9);
	return n;
};

/** An index as VBA reads it: a fractional index rounds half to even (a(1.5) is a(2)). */
const indexOf = (n: number): number => (Number.isInteger(n) ? n : roundEven(n));

/**
 * A VBA array ([MS-VBAL] 2.1.1, 5.4.3.3): any rank, any lower bounds, fixed or resizable, with
 * typed or Variant elements. Elements are stored column-major (the first index varies fastest),
 * the order `For Each` visits them in. Indexing out of range or with the wrong rank raises
 * error 9; resizing a fixed or locked array raises error 10. The array is a mutable container:
 * stores copy it (see {@link copyValue}).
 */
export class VbaArray implements CopySlots {
	/** The bounds of each dimension; empty for an unallocated dynamic array. */
	bounds: Bound[];
	/** The elements in storage order (column-major). */
	data: Value[];
	/** Raised while `For Each` walks the array or a ByRef element is borrowed (error 10). */
	locked = 0;
	/** True for an array declared with bounds, which ReDim cannot resize. */
	readonly fixed: boolean;
	readonly counting: boolean;
	private readonly init: () => Value;
	private readonly env: VbaEnv;

	/** @param elemVt the element's declared type: a `VT.*` scalar, `VT.Variant`, `VT.Object` or `VT.UserDefinedType`. */
	constructor(
		readonly elemVt: number,
		bounds: readonly Bound[] = [],
		options: ArrayOptions = {},
	) {
		this.fixed = options.fixed ?? false;
		this.counting = options.counting ?? false;
		this.env = options.env ?? DEFAULT_ENV;
		this.init = options.init ?? (() => defaultFor(elemVt));
		this.bounds = [];
		this.data = [];
		if (bounds.length > 0) this.allocate(bounds);
	}

	/** The number of dimensions; 0 when unallocated. */
	get rank(): number {
		return this.bounds.length;
	}

	/** The total number of elements. */
	get count(): number {
		return this.data.length;
	}

	private allocate(bounds: readonly Bound[]): void {
		let count = 1;
		for (const b of bounds) {
			int32(b.lo);
			int32(b.hi);
			if (b.hi < b.lo) throw new VbaRuntimeError(9);
			count *= b.hi - b.lo + 1;
		}
		checkArraySize(count, bounds.length, this.env.limits);
		chargeWork(this.env, count);
		this.bounds = bounds.map((b) => ({ lo: b.lo, hi: b.hi }));
		this.data = Array.from({ length: count }, () => this.init());
	}

	/** The storage offset of an index tuple; error 9 when out of range or of the wrong rank. */
	offset(indices: readonly number[]): number {
		if (indices.length !== this.bounds.length) throw new VbaRuntimeError(9);
		let offset = 0;
		let stride = 1;
		for (let i = 0; i < indices.length; i++) {
			const b = this.bounds[i] as Bound;
			const index = indexOf(indices[i] as number);
			if (!(index >= b.lo && index <= b.hi)) throw new VbaRuntimeError(9);
			offset += (index - b.lo) * stride;
			stride *= b.hi - b.lo + 1;
		}
		return offset;
	}

	/** Reads an element; error 9 when out of range or of the wrong rank. */
	get(indices: readonly number[]): Value {
		return this.data[this.offset(indices)] as Value;
	}

	/**
	 * Stores an element, Let-coerced to the element type (objects as-is in Object arrays; arrays
	 * and UDTs copied, see copy.ts).
	 */
	set(indices: readonly number[], value: Value): void {
		this.store(this.offset(indices), value);
	}

	private store(offset: number, value: Value): void {
		const next = this.coerce(value);
		if (this.counting) {
			retain(next);
			release(this.data[offset] as Value);
		}
		this.data[offset] = next;
	}

	/** Releases every element's reference (a counting array whose variable goes away). */
	releaseAll(): void {
		if (this.counting) for (const v of this.data) release(v);
	}

	/** The storage offset of a one-dimensional index. */
	private offset1(index: number): number {
		const b = this.bounds[0];
		const i = indexOf(index);
		if (this.bounds.length !== 1 || !b || !(i >= b.lo && i <= b.hi)) throw new VbaRuntimeError(9);
		return i - b.lo;
	}

	/** `get([index])` for a one-dimensional array, without the index tuple. */
	get1(index: number): Value {
		return this.data[this.offset1(index)] as Value;
	}

	/** `set([index], value)` for a one-dimensional array, without the index tuple. */
	set1(index: number, value: Value): void {
		this.store(this.offset1(index), value);
	}

	private coerce(value: Value): Value {
		const vt = this.elemVt;
		if (vt === VT.Variant) return copyValue(value);
		if (vt === VT.Object) {
			if (value.vt !== 9) throw new VbaRuntimeError(424);
			return value;
		}
		if (vt === VT.UserDefinedType) {
			if (value.vt !== 36) throw new VbaRuntimeError(13);
			return copyValue(value);
		}
		return letAs(vt, value, this.env);
	}

	/** `LBound(a, dim)`: error 9 for an unallocated array or a bad dimension. */
	lbound(dim = 1): number {
		const b = this.bounds[dim - 1];
		if (!b) throw new VbaRuntimeError(9);
		return b.lo;
	}

	/** `UBound(a, dim)`: error 9 for an unallocated array or a bad dimension. */
	ubound(dim = 1): number {
		const b = this.bounds[dim - 1];
		if (!b) throw new VbaRuntimeError(9);
		return b.hi;
	}

	/**
	 * `ReDim [Preserve]` ([MS-VBAL] 5.4.3.3). Preserve keeps the elements in storage order and may
	 * change only the last dimension: its upper bound, and also its lower bound when the array is
	 * held in a Variant (`inVariant`; Office allows `v = Array(1, 2, 3): ReDim Preserve v(-1 To 1)`
	 * but raises 9 for a typed array, `Variant()` included).
	 */
	redim(bounds: readonly Bound[], preserve = false, inVariant = false): void {
		if (this.fixed || this.locked > 0) throw new VbaRuntimeError(10);
		if (!preserve || this.bounds.length === 0) {
			const dropped = this.data;
			this.allocate(bounds);
			if (this.counting) for (const v of dropped) release(v);
			return;
		}
		const rank = this.bounds.length;
		if (bounds.length !== rank) throw new VbaRuntimeError(9);
		for (let i = 0; i < rank; i++) {
			const now = this.bounds[i] as Bound;
			const next = bounds[i] as Bound;
			const last = i === rank - 1;
			if ((next.lo !== now.lo && !(last && inVariant)) || (!last && next.hi !== now.hi))
				throw new VbaRuntimeError(9);
		}
		const last = bounds[rank - 1] as Bound;
		if (last.hi < last.lo) throw new VbaRuntimeError(9);
		const sliceSize =
			this.data.length /
			((this.bounds[rank - 1] as Bound).hi - (this.bounds[rank - 1] as Bound).lo + 1);
		const count = sliceSize * (last.hi - last.lo + 1);
		checkArraySize(count, rank, this.env.limits);
		chargeWork(this.env, count);
		const kept = this.data.slice(0, Math.min(count, this.data.length));
		if (this.counting) for (const v of this.data.slice(kept.length)) release(v);
		while (kept.length < count) kept.push(this.init());
		this.data = kept;
		this.bounds = [...this.bounds.slice(0, -1), { lo: last.lo, hi: last.hi }];
	}

	/** `Erase`: a fixed array is reset to default values, a resizable one loses its storage. */
	erase(): void {
		if (this.locked > 0) throw new VbaRuntimeError(10);
		this.releaseAll();
		if (this.fixed) this.data = this.data.map(() => this.init());
		else {
			this.bounds = [];
			this.data = [];
		}
	}

	/**
	 * A deep copy (UDT and array elements are copied too). The copy keeps the fixed size of a fixed
	 * array unless `resizable` (what assigning to a resizable array variable makes).
	 */
	copy(resizable = false): VbaArray {
		const out = (copyValue({ vt: 8192, v: this }) as { v: VbaArray }).v;
		return resizable && out.fixed ? out.shallowCopy(false) : out;
	}

	/** A copy sharing the element values (copy.ts copies the nested ones). */
	shallowCopy(fixed = this.fixed): VbaArray {
		chargeWork(this.env, this.data.length);
		// The copy does not count: its objects may now outlive this array's references.
		if (this.counting) for (const v of this.data) escape(v);
		const out = new VbaArray(this.elemVt, [], { init: this.init, env: this.env, fixed });
		out.bounds = this.bounds.map((b) => ({ ...b }));
		out.data = this.data.slice();
		return out;
	}

	get slots(): Value[] {
		return this.data;
	}

	/** The elements in `For Each` order. */
	values(): readonly Value[] {
		return this.data;
	}
}

/** Builds a one-dimensional Variant array from values (the `Array` function, ParamArray). */
export function arrayOf(values: readonly Value[], lo = 0, env: VbaEnv = DEFAULT_ENV): VbaArray {
	const a = new VbaArray(VT.Variant, [], { env });
	if (values.length === 0) {
		a.bounds = [{ lo, hi: lo - 1 }];
		return a;
	}
	checkArraySize(values.length, 1, env.limits);
	a.bounds = [{ lo, hi: lo + values.length - 1 }];
	a.data = values.map(copyValue);
	return a;
}

/**
 * Let-assignment of a whole array to a resizable array variable ([MS-VBAL] 5.5.1.2.6-7): a copy
 * when the element types match, a String's bytes for a Byte array, else error 13.
 */
export function assignArray(elemVt: number, v: Value, env: VbaEnv = DEFAULT_ENV): VbaArray {
	if (v.vt === 8 && elemVt === VT.Byte) {
		checkArraySize(v.v.length * 2, 1, env.limits);
		const a = new VbaArray(VT.Byte, [], { env });
		a.bounds = [{ lo: 0, hi: v.v.length * 2 - 1 }];
		for (let i = 0; i < v.v.length; i++) {
			const u = v.v.charCodeAt(i);
			a.data.push(vByte(u & 0xff), vByte(u >> 8));
		}
		return a;
	}
	if (v.vt !== 8192) throw new VbaRuntimeError(13);
	if (elemVt !== VT.Variant && v.v.elemVt !== elemVt) throw new VbaRuntimeError(13);
	return v.v.copy(true);
}
