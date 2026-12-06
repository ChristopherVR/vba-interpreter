// Variable storage ([MS-VBAL] 5.2.3.1, 5.5): one `Ref` class per kind of declared type, so a store
// applies VBA's rules for that type. Locals, module variables, class fields, array parameters and
// temporaries all use these.
import {
	EMPTY,
	NOTHING,
	VbaArray,
	VbaRuntimeError,
	assignArray,
	copyValue,
	defaultFor,
	fixLen,
	letAs,
	vArr,
	vStr,
	vUdt,
	type Ref,
	type Udt,
	type UdtType,
	type Value,
	type VbaLimits,
	type VbaLocale,
	type VObj,
} from '../runtime/index';
import { defaultInterface, escape, release, retain } from './objects/lifetime';

/** A Variant variable. Holds any value; object references are counted. */
export class VariantCell implements Ref {
	constructor(public value: Value = EMPTY) {}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		if (v.vt === 9 || this.value.vt === 9) {
			retain(v);
			release(this.value);
			v = defaultInterface(v);
		} else if (v.vt === 8192 || v.vt === 36) v = copyValue(v);
		this.value = v;
	}
}

/** A temporary passed for a ByRef parameter given an expression: writes go nowhere else. */
export class TempCell extends VariantCell {}

/** A variable of a scalar type: stores are Let-coerced to it. */
export class ScalarCell implements Ref {
	value: Value;
	constructor(
		readonly vt: number,
		private readonly locale: VbaLocale,
	) {
		this.value = defaultFor(vt);
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		this.value = v.vt === this.vt ? v : letAs(this.vt, v, this.locale);
	}
}

/** `String * n`: padded with spaces or cut to n characters. */
export class FixedStringCell implements Ref {
	value: Value;
	constructor(
		private readonly length: number,
		private readonly locale: VbaLocale,
	) {
		this.value = vStr('\0'.repeat(length));
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		const s = letAs(8, v, this.locale);
		this.value = vStr(fixLen((s as { v: string }).v, this.length));
	}
}

/** An object variable (`As Object`, `As Class`): Set stores, converted to the declared interface. */
export class ObjectCell implements Ref {
	value: VObj = NOTHING;
	constructor(private readonly cast: (v: Value) => Value = (v) => v) {}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		if (v.vt !== 9) throw new VbaRuntimeError(v.vt === 0 ? 91 : 13);
		const next = this.cast(v);
		retain(next);
		release(this.value);
		this.value = next as VObj;
	}
}

/** `Dim x As New Class`: a new object is created whenever the variable is used while Nothing. */
export class AutoNewCell extends ObjectCell {
	constructor(
		private readonly create: () => Value,
		cast?: (v: Value) => Value,
	) {
		super(cast);
	}
	override get(): Value {
		if (this.value.v === null) this.set(this.create());
		return this.value;
	}
	/** The value without creating an object (`x Is Nothing` is never True for As New). */
	peek(): Value {
		return this.value;
	}
}

/** An array variable: whole-array assignment copies ([MS-VBAL] 5.5.1.2.6). */
export class ArrayCell implements Ref {
	value: Value;
	constructor(
		readonly array: VbaArray,
		private readonly limits: VbaLimits,
	) {
		this.value = vArr(array);
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		const current = (this.value as { v: VbaArray }).v;
		if (current.fixed) throw new VbaRuntimeError(13, "Can't assign to array");
		this.value = vArr(assignArray(current.elemVt, v, this.limits));
	}
}

/** A user-defined type variable: assignment copies the record. */
export class UdtCell implements Ref {
	value: Value;
	constructor(private readonly type: UdtType) {
		this.value = vUdt(type.create());
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		if (v.vt !== 36 || v.v.type !== this.type) throw new VbaRuntimeError(13);
		this.value = copyValue(v);
	}
}

/** Builds a fresh array of an element type (a declared `Dim a(1 To 3) As Long`). */
export function newArray(
	elemVt: number,
	bounds: readonly { lo: number; hi: number }[],
	fixed: boolean,
	limits: VbaLimits,
	locale: VbaLocale,
	init?: () => Value,
): VbaArray {
	return new VbaArray(elemVt, bounds, { fixed, limits, locale, ...(init ? { init } : {}) });
}

/** An element of an array, as a ByRef argument or the target of a store. */
export class ElementRef implements Ref {
	constructor(
		readonly array: VbaArray,
		readonly at: readonly number[],
	) {}
	get(): Value {
		return this.array.get(this.at);
	}
	set(v: Value): void {
		escape(v);
		if (v.vt === 8192) v = copyValue(v);
		this.array.set(this.at, v);
	}
}

/** A field of a user-defined type value. */
export class FieldRef implements Ref {
	constructor(
		readonly udt: Udt,
		readonly index: number,
	) {}
	get(): Value {
		return this.udt.values[this.index] as Value;
	}
	set(v: Value): void {
		escape(v);
		this.udt.set((this.udt.type.fields[this.index] as { name: string }).name, v);
	}
}

/** `Dim a(n) As New Class`: an element read while Nothing gets a new object first. */
export class AutoNewArray extends VbaArray {
	constructor(
		elemVt: number,
		bounds: readonly { lo: number; hi: number }[],
		options: ConstructorParameters<typeof VbaArray>[2],
		private readonly create: () => Value,
	) {
		super(elemVt, bounds, options);
	}

	override get(indices: readonly number[]): Value {
		const v = super.get(indices);
		if (v.vt !== 9 || v.v !== null) return v;
		const o = this.create();
		escape(o);
		super.set(indices, o);
		return o;
	}
}
