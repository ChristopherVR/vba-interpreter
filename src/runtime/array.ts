// VBA arrays ([MS-VBAL] 2.1.1, 5.4.3.3): any rank, arbitrary lower bounds, fixed or resizable,
// typed or Variant elements. Elements are stored column-major (the first index varies fastest),
// which is the order `For Each` visits them in.
import { letAs } from './coerce';
import { VbaRuntimeError } from './errors';
import { checkArraySize, DEFAULT_LIMITS, type VbaLimits } from './limits';
import type { VbaLocale } from './locale';
import { copyValue } from './copy';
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

export interface Bound {
	readonly lo: number;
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

export interface ArrayOptions {
	/** Declared with bounds (`Dim a(3)`): cannot be ReDimmed or Erased to nothing. */
	readonly fixed?: boolean;
	/** Builds a fresh element (UDT element types). Defaults to `defaultFor(elemVt)`. */
	readonly init?: () => Value;
	readonly limits?: VbaLimits;
	readonly locale?: VbaLocale;
}

const int32 = (n: number): number => {
	if (!Number.isInteger(n) || n < -2_147_483_648 || n > 2_147_483_647) throw new VbaRuntimeError(9);
	return n;
};

export class VbaArray {
	bounds: Bound[];
	data: Value[];
	/** Raised while `For Each` walks the array or a ByRef element is borrowed (error 10). */
	locked = 0;
	readonly fixed: boolean;
	private readonly init: () => Value;
	private readonly limits: VbaLimits;
	private readonly locale: VbaLocale | undefined;

	/** @param elemVt the element's declared type: a `VT.*` scalar, `VT.Variant`, `VT.Object` or `VT.UserDefinedType`. */
	constructor(
		readonly elemVt: number,
		bounds: readonly Bound[] = [],
		options: ArrayOptions = {},
	) {
		this.fixed = options.fixed ?? false;
		this.limits = options.limits ?? DEFAULT_LIMITS;
		this.locale = options.locale;
		this.init = options.init ?? (() => defaultFor(elemVt));
		this.bounds = [];
		this.data = [];
		if (bounds.length > 0) this.allocate(bounds);
	}

	get rank(): number {
		return this.bounds.length;
	}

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
		checkArraySize(count, bounds.length, this.limits);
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
			const index = indices[i] as number;
			if (!(index >= b.lo && index <= b.hi)) throw new VbaRuntimeError(9);
			offset += (index - b.lo) * stride;
			stride *= b.hi - b.lo + 1;
		}
		return offset;
	}

	get(indices: readonly number[]): Value {
		return this.data[this.offset(indices)] as Value;
	}

	/** Stores an element, Let-coerced to the element type (objects as-is in Object arrays). */
	set(indices: readonly number[], value: Value): void {
		const offset = this.offset(indices);
		this.data[offset] = this.coerce(value);
	}

	private coerce(value: Value): Value {
		const vt = this.elemVt;
		if (vt === VT.Variant) return value;
		if (vt === VT.Object) {
			if (value.vt !== 9) throw new VbaRuntimeError(424);
			return value;
		}
		if (vt === VT.UserDefinedType) {
			if (value.vt !== 36) throw new VbaRuntimeError(13);
			return copyValue(value);
		}
		return letAs(vt, value, this.locale);
	}

	/** `LBound(a, dim)`: error 9 for an unallocated array or a bad dimension. */
	lbound(dim = 1): number {
		const b = this.bounds[dim - 1];
		if (!b) throw new VbaRuntimeError(9);
		return b.lo;
	}

	ubound(dim = 1): number {
		const b = this.bounds[dim - 1];
		if (!b) throw new VbaRuntimeError(9);
		return b.hi;
	}

	/** `ReDim [Preserve]` ([MS-VBAL] 5.4.3.3). */
	redim(bounds: readonly Bound[], preserve = false): void {
		if (this.fixed || this.locked > 0) throw new VbaRuntimeError(10);
		if (!preserve || this.bounds.length === 0) {
			this.allocate(bounds);
			return;
		}
		const rank = this.bounds.length;
		if (bounds.length !== rank) throw new VbaRuntimeError(9);
		for (let i = 0; i < rank; i++) {
			const now = this.bounds[i] as Bound;
			const next = bounds[i] as Bound;
			if (next.lo !== now.lo || (i < rank - 1 && next.hi !== now.hi)) throw new VbaRuntimeError(9);
		}
		const last = bounds[rank - 1] as Bound;
		if (last.hi < last.lo) throw new VbaRuntimeError(9);
		const sliceSize =
			this.data.length /
			((this.bounds[rank - 1] as Bound).hi - (this.bounds[rank - 1] as Bound).lo + 1);
		const count = sliceSize * (last.hi - last.lo + 1);
		checkArraySize(count, rank, this.limits);
		const kept = this.data.slice(0, Math.min(count, this.data.length));
		while (kept.length < count) kept.push(this.init());
		this.data = kept;
		this.bounds = [...this.bounds.slice(0, -1), { lo: last.lo, hi: last.hi }];
	}

	/** `Erase`: a fixed array is reset to default values, a resizable one loses its storage. */
	erase(): void {
		if (this.locked > 0) throw new VbaRuntimeError(10);
		if (this.fixed) this.data = this.data.map(() => this.init());
		else {
			this.bounds = [];
			this.data = [];
		}
	}

	/** A deep copy (array assignment copies; UDT and array elements are copied too). */
	copy(): VbaArray {
		const out = new VbaArray(this.elemVt, [], {
			init: this.init,
			limits: this.limits,
			...(this.locale ? { locale: this.locale } : {}),
		});
		out.bounds = this.bounds.map((b) => ({ ...b }));
		out.data = this.data.map(copyValue);
		return out;
	}

	/** The elements in `For Each` order. */
	values(): readonly Value[] {
		return this.data;
	}
}

/** Builds a one-dimensional Variant array from values (the `Array` function, ParamArray). */
export function arrayOf(values: readonly Value[], lo = 0, limits?: VbaLimits): VbaArray {
	const a = new VbaArray(VT.Variant, [], limits ? { limits } : {});
	if (values.length === 0) {
		a.bounds = [{ lo, hi: lo - 1 }];
		return a;
	}
	checkArraySize(values.length, 1, limits);
	a.bounds = [{ lo, hi: lo + values.length - 1 }];
	a.data = values.map(copyValue);
	return a;
}

/**
 * Let-assignment of a whole array to a resizable array variable ([MS-VBAL] 5.5.1.2.6-7): a copy
 * when the element types match, a String's bytes for a Byte array, else error 13.
 */
export function assignArray(elemVt: number, v: Value, limits?: VbaLimits): VbaArray {
	if (v.vt === 8 && elemVt === VT.Byte) {
		checkArraySize(v.v.length * 2, 1, limits);
		const a = new VbaArray(VT.Byte, [], limits ? { limits } : {});
		a.bounds = [{ lo: 0, hi: v.v.length * 2 - 1 }];
		for (let i = 0; i < v.v.length; i++) {
			const u = v.v.charCodeAt(i);
			a.data.push(vByte(u & 0xff), vByte(u >> 8));
		}
		return a;
	}
	if (v.vt !== 8192) throw new VbaRuntimeError(13);
	if (elemVt !== VT.Variant && v.v.elemVt !== elemVt) throw new VbaRuntimeError(13);
	return v.v.copy();
}
