// VBA arrays ([MS-VBAL] 2.1.1, 5.4.3.3): any rank, arbitrary lower bounds, fixed or resizable,
// typed or Variant elements. Elements are stored column-major (the first index varies fastest),
// which is the order `For Each` visits them in.
import { fixedInit, fixLen, letAs } from './coerce';
import { copyValue, type CopySlots } from './copy';
import { DEFAULT_ENV, chargeWork, pollWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { roundEven } from './fixed';
import { Holder } from './holder';
import { isHeld } from './lifetime';
import { checkArraySize, checkFixedLength, checkNestedSize } from './limits';
import { defaultFor } from './default-value';
import { assignRecord } from './udt';
import { VT, vStr, type Value } from './value';

/** The bounds of one array dimension, both inclusive (`Dim a(lo To hi)`). */
export interface Bound {
	/** The lower bound (`LBound`). */
	readonly lo: number;
	/** The upper bound (`UBound`); `lo - 1` for an empty dimension. */
	readonly hi: number;
}

/** Options for a new {@link VbaArray}. */
export interface ArrayOptions {
	/** Declared with bounds (`Dim a(3)`): cannot be ReDimmed or Erased to nothing. */
	readonly fixed?: boolean;
	/** Builds a fresh element (UDT element types). Defaults to `defaultFor(elemVt)`. */
	readonly init?: () => Value;
	/** The elements one `init` element holds itself (`UdtType.size`): bounds what is created. */
	readonly elementSize?: number;
	/** Width of each element declared as String * n. */
	readonly fixedStringLength?: number;
	/** Regional settings for element coercion and the size limits. */
	readonly env?: VbaEnv;
	/**
	 * The array is made for a variable, which owns it from the start (holder.ts): it holds a
	 * reference to each object stored in it, and `releaseAll` gives them back when the variable
	 * goes. Any other array is owned from the first `retain` of it to the last `release`.
	 */
	readonly counting?: boolean;
	/** Checks an object stored in an `As Class` element, or gives the interface it is held by. */
	readonly cast?: (v: Value) => Value;
}

const NONE: readonly Value[] = [];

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
export class VbaArray extends Holder implements CopySlots {
	/** The bounds of each dimension; empty for an unallocated dynamic array. */
	bounds: Bound[];
	/** The elements in storage order (column-major). */
	data: Value[];
	/** Raised while `For Each` walks the array or a ByRef element is borrowed (error 10). */
	locked = 0;
	/**
	 * Raised as well while a VBA `For Each` walks the array: the Variant holding it then takes no
	 * other value and no new array (error 10).
	 */
	held = 0;
	/** True for an array declared with bounds, which ReDim cannot resize. */
	readonly fixed: boolean;
	/** Made for a variable, which owns it (`ArrayOptions.counting`). */
	readonly counting: boolean;
	private readonly init: () => Value;
	readonly env: VbaEnv;
	private readonly elementSize: number;
	private readonly cast: ((v: Value) => Value) | undefined;
	readonly fixedStringLength: number | undefined;

	/** @param elemVt the element's declared type: a `VT.*` scalar, `VT.Variant`, `VT.Object` or `VT.UserDefinedType`. */
	constructor(
		readonly elemVt: number,
		bounds: readonly Bound[] = [],
		options: ArrayOptions = {},
	) {
		super();
		this.fixed = options.fixed ?? false;
		this.counting = options.counting ?? false;
		this.env = options.env ?? DEFAULT_ENV;
		this.cast = options.cast;
		this.elementSize = options.elementSize ?? 1;
		this.fixedStringLength = options.fixedStringLength;
		if (this.fixedStringLength !== undefined) {
			const width = this.fixedStringLength;
			if (elemVt !== VT.String) throw new VbaRuntimeError(5);
			checkFixedLength(width, this.env.limits);
			let initial: string | undefined;
			this.init = () => vStr((initial ??= fixedInit(width)));
		} else this.init = options.init ?? (() => defaultFor(elemVt));
		this.bounds = [];
		this.data = [];
		if (this.counting) this.retain();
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
		const data = this.fill([], count);
		this.adopt(data);
		this.bounds = bounds.map((b) => ({ lo: b.lo, hi: b.hi }));
		this.data = data;
	}

	/** Appends new elements up to `count`, looking at the clock while large ones are built. */
	private fill(data: Value[], count: number): Value[] {
		checkNestedSize(count * this.elementSize, this.env.limits);
		const every = Math.max(1, Math.floor(65_536 / this.elementSize));
		for (let i = data.length; i < count; i++) {
			if (i % every === every - 1) pollWork(this.env);
			data.push(this.init());
		}
		return data;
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
		const old = this.data[offset] as Value;
		if (!isHeld(old) && !isHeld(value)) {
			// Nothing to count, the common case.
			this.data[offset] = this.coerce(value);
			return;
		}
		// The element stays the same storage: its address and references to its fields remain good.
		if (this.elemVt === 36 && old.vt === 36 && value.vt === 36 && old.v.type === value.v.type)
			return assignRecord(old.v, value.v);
		// An array held in a Variant element is locked there while a For Each walks it.
		if (old.vt === 8192 && old.v.held > 0) throw new VbaRuntimeError(10);
		this.put(offset, this.coerce(value));
	}

	/** The variable a `counting` array was made for goes away. */
	releaseAll(): void {
		if (this.counting) this.release();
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
			return this.cast ? this.cast(value) : value;
		}
		if (vt === VT.UserDefinedType) {
			if (value.vt !== 36) throw new VbaRuntimeError(13);
			return copyValue(value);
		}
		const converted = letAs(vt, value, this.env);
		if (converted.vt === VT.String && this.fixedStringLength !== undefined) {
			chargeWork(this.env, this.fixedStringLength);
			return vStr(fixLen(converted.v, this.fixedStringLength));
		}
		return converted;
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
		if ((this.fixed && !inVariant) || this.locked > 0) throw new VbaRuntimeError(10);
		if (!preserve || this.bounds.length === 0) {
			const dropped = this.data;
			this.allocate(bounds);
			this.drop(dropped);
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
		const keep = Math.min(count, this.data.length);
		const kept = this.fill(this.data.slice(0, keep), count);
		const dropped = this.data.slice(keep);
		this.data = kept;
		this.bounds = [...this.bounds.slice(0, -1), { lo: last.lo, hi: last.hi }];
		this.adopt(kept, keep);
		this.drop(dropped);
	}

	/** `Erase`: a fixed array is reset to default values, a resizable one loses its storage. */
	erase(): void {
		if (this.locked > 0) throw new VbaRuntimeError(10);
		this.reset();
	}

	/** `erase` of an array whose variable goes: nothing can lock it then. */
	reset(): void {
		const dropped = this.data;
		if (this.fixed) this.data = dropped.map(() => this.init());
		else {
			this.bounds = [];
			this.data = [];
		}
		this.adopt(this.data);
		this.drop(dropped);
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
		const out = new VbaArray(this.elemVt, [], {
			init: this.init,
			env: this.env,
			elementSize: this.elementSize,
			fixed,
			...(this.fixedStringLength !== undefined
				? { fixedStringLength: this.fixedStringLength }
				: {}),
			...(this.cast ? { cast: this.cast } : {}),
		});
		out.bounds = this.bounds.map((b) => ({ ...b }));
		out.data = this.data.slice();
		out.plain = this.plain;
		return out;
	}

	get slots(): Value[] {
		return this.data;
	}

	/** The maker of a `counting` array may write its elements directly. */
	protected override get tracked(): boolean {
		return !this.counting;
	}

	protected override get contents(): readonly Value[] {
		const vt = this.elemVt;
		if (vt === VT.Variant || vt === VT.Object) return this.data;
		const first = vt === VT.UserDefinedType ? this.data[0] : undefined;
		return first?.vt === 36 && first.v.type.holds ? this.data : NONE;
	}

	/** The elements in `For Each` order. */
	values(): readonly Value[] {
		return this.data;
	}
}
