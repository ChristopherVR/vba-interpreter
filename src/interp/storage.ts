// Variable storage ([MS-VBAL] 5.2.3.1, 5.5): one `Ref` class per kind of declared type, so a store
// applies VBA's rules for that type. Locals, module variables, class fields, array parameters and
// temporaries all use these.
import {
	EMPTY,
	NOTHING,
	VbaArray,
	VbaRuntimeError,
	assignArray,
	assignRecord,
	checkFixedLength,
	copyValue,
	defaultFor,
	fixLen,
	letAs,
	vArr,
	vStr,
	vUdt,
	VT,
	letPlaceOf,
	type LetPlace,
	type Ref,
	type Udt,
	type UdtType,
	type Value,
	type VbaEnv,
	type VObj,
} from '../runtime/index';
import { defaultInterface, escape, release, retain } from './objects/lifetime';
import type { MaybePromise } from './async';
import type { RunContext } from './run-context';

/** A Variant variable. Holds any value; object references are counted. */
export class VariantCell implements Ref {
	constructor(public value: Value = EMPTY) {}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		const old = this.value;
		// The array a For Each walks stays in its variable until the loop ends.
		if (old.vt === 8192 && old.v.held > 0) throw new VbaRuntimeError(10);
		if (v.vt === 9 || old.vt === 9) {
			retain(v);
			release(old);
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
		private readonly env: VbaEnv,
	) {
		this.value = defaultFor(vt);
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		this.value = v.vt === this.vt ? v : letAs(this.vt, v, this.env);
	}
}

/** `String * n`: padded with spaces or cut to n characters. */
export class FixedStringCell implements Ref {
	value: Value;
	constructor(
		private readonly length: number,
		private readonly env: VbaEnv,
	) {
		checkFixedLength(length, env.limits);
		this.value = vStr('\0'.repeat(length));
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		const s = letAs(8, v, this.env);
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
		/** Creates the object, waiting for an asynchronous Class_Initialize (compiled reads). */
		private readonly createLater?: (run: RunContext) => MaybePromise<Value>,
	) {
		super(cast);
	}
	/** The object, created first when Nothing; a Promise only for an asynchronous Class_Initialize. */
	ensure(run: RunContext): MaybePromise<Value> {
		if (this.value.v !== null || !this.createLater) return this.get();
		const r = this.createLater(run);
		const keep = (v: Value): Value => {
			if (this.value.v === null) this.set(v);
			return this.value;
		};
		return r instanceof Promise ? r.then(keep) : keep(r);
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
		private readonly env: VbaEnv,
	) {
		this.value = vArr(array);
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		const current = (this.value as { v: VbaArray }).v;
		if (current.fixed) throw new VbaRuntimeError(13, "Can't assign to array");
		const next = vArr(assignArray(current.elemVt, v, this.env, current.fixedStringLength));
		current.releaseAll();
		this.value = next;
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
		assignRecord((this.value as { v: Udt }).v, v.v);
	}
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
		if (!this.array.counting) escape(v);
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
		const v = this.udt.values[this.index] as Value;
		if (v.vt !== 9 || v.v !== null) return v;
		// A field `As New Class` gets its object when it is used.
		const create = this.udt.type.fields[this.index]?.create;
		if (!create) return v;
		this.set(create());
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
		if (!this.counting) escape(o);
		super.set(indices, o);
		return o;
	}
}

/**
 * How a place takes a Let (runtime `letInto`): an object variable, element or UDT field assigns
 * its object's default member, a Variant one keeps an object's default member read once, any other
 * converts.
 */
export function letPlaceOfRef(ref: Ref): LetPlace {
	if (ref instanceof ObjectCell) return 'object';
	if (ref instanceof VariantCell) return 'variant';
	if (ref instanceof ElementRef) return letPlaceOf(ref.array.elemVt);
	if (ref instanceof FieldRef) return letPlaceOf(ref.udt.type.fields[ref.index]?.vt ?? VT.Variant);
	return 'typed';
}
