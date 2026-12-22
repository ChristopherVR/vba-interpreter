// Variable storage ([MS-VBAL] 5.2.3.1, 5.5): one `Ref` class per kind of declared type, so a store
// applies VBA's rules for that type. Locals, module variables, class fields, array parameters and
// temporaries all use these. A variable's cell owns what it holds (runtime/lifetime.ts): it
// retains the object, array or record stored in it and releases the one it replaces, and
// `releaseCell` gives back the last one when the variable goes. A temporary owns nothing.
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
import { ensured, isNothing, partly, type Creator } from './as-new';
import { defaultInterface, isHeld, release, retain } from './objects/lifetime';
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
		if (isHeld(v)) v = v.vt === 9 ? defaultInterface(v) : copyValue(v);
		else if (!isHeld(old)) {
			this.value = v;
			return;
		}
		this.adopt(v);
	}
	/** Takes a value made for this variable (a ReDim's new array) without copying it. */
	adopt(v: Value): void {
		const old = this.value;
		retain(v);
		this.value = v;
		release(old);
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
		const old = this.value;
		retain(next);
		this.value = next as VObj;
		release(old);
	}
}

/** The value of a place, waiting for the Class_Initialize of an As New one that has no object. */
export function read(place: Ref, run: RunContext): MaybePromise<Value> {
	return place instanceof AutoNewCell || place instanceof FieldRef || place instanceof ElementRef
		? place.ensure(run)
		: place.get();
}

/** `Dim x As New Class`: a new object is created whenever the variable is used while Nothing. */
export class AutoNewCell extends ObjectCell {
	constructor(
		private readonly create: Creator,
		cast?: (v: Value) => Value,
	) {
		super(cast);
	}
	/** The object, created first when Nothing; a Promise only for an asynchronous Class_Initialize. */
	ensure(run: RunContext): MaybePromise<Value> {
		return ensured(this, this.create.later, run, () => this.value.v === null);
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

/**
 * An array variable: whole-array assignment copies ([MS-VBAL] 5.5.1.2.6). It is given an array
 * made for it (`ArrayOptions.counting` when the elements can hold objects).
 */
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
		retain(next);
		this.value = next;
		release(vArr(current));
	}
	/** Drops the objects in it; what a procedure still running stores in it later is counted. */
	clear(): void {
		const { v } = this.value as { v: VbaArray };
		if (v.elemVt === VT.Variant || v.elemVt === VT.Object || v.elemVt === 36) v.reset();
	}
}

/** A user-defined type variable: assignment copies the record. */
export class UdtCell implements Ref {
	value: Value;
	constructor(private readonly type: UdtType) {
		this.value = vUdt(type.create());
		retain(this.value);
	}
	get(): Value {
		return this.value;
	}
	set(v: Value): void {
		if (v.vt !== 36 || v.v.type !== this.type) throw new VbaRuntimeError(13);
		assignRecord((this.value as { v: Udt }).v, v.v);
	}
	/** Drops what it holds, as `ArrayCell.clear`. */
	clear(): void {
		if (this.type.holds) this.set(vUdt(this.type.create()));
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
	/** As `AutoNewCell.ensure`, for an array declared As New. */
	ensure(run: RunContext): MaybePromise<Value> {
		return elementOf(this.array, this.at, run);
	}
	/** As `AutoNewCell.peek`. */
	peek(): Value {
		return this.array instanceof AutoNewArray ? this.array.peek(this.at) : this.get();
	}
	set(v: Value): void {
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
	/** As `AutoNewCell.ensure`, for a field declared As New. */
	ensure(run: RunContext): MaybePromise<Value> {
		const create = this.udt.type.fields[this.index]?.create as Creator | undefined;
		if (!create) return this.get();
		return ensured(this, partly(create), run, () => isNothing(this.peek()));
	}
	/** As `AutoNewCell.peek`. */
	peek(): Value {
		return this.udt.values[this.index] as Value;
	}
	set(v: Value): void {
		this.udt.set((this.udt.type.fields[this.index] as { name: string }).name, v);
	}
}

/** An array whose elements may be As New: reading one may wait for its Class_Initialize. */
export abstract class LazyArray extends VbaArray {
	abstract ensure(at: readonly number[], run: RunContext): MaybePromise<Value>;
}

/** An element of an array, waiting for its object when it is As New. */
export const elementOf = (
	a: VbaArray,
	at: readonly number[],
	run: RunContext,
): MaybePromise<Value> => (a instanceof LazyArray ? a.ensure(at, run) : a.get(at));

/** `Dim a(n) As New Class`: an element read while Nothing gets a new object first. */
export class AutoNewArray extends LazyArray {
	constructor(
		elemVt: number,
		bounds: readonly { lo: number; hi: number }[],
		options: ConstructorParameters<typeof VbaArray>[2],
		private readonly create: Creator,
	) {
		super(elemVt, bounds, options);
	}

	/** The element, as `AutoNewCell.ensure` gives a variable's object. */
	ensure(at: readonly number[], run: RunContext): MaybePromise<Value> {
		return ensured(new ElementRef(this, at), partly(this.create), run, () =>
			isNothing(this.peek(at)),
		);
	}

	peek(at: readonly number[]): Value {
		return super.get(at);
	}

	override get(indices: readonly number[]): Value {
		const v = super.get(indices);
		if (v.vt !== 9 || v.v !== null) return v;
		const o = this.create();
		super.set(indices, o);
		return o;
	}
}

/**
 * Whether a variable passed ByRef can stand for a parameter that stores `vt` (a scalar's
 * `VarType`, or 9 for an object; undefined for a type that takes any variable). A host's own
 * reference is used as it is.
 */
export function holdsType(ref: Ref, vt: number | undefined): boolean {
	if (vt === undefined) return true;
	if (ref instanceof ScalarCell) return ref.vt === vt;
	if (ref instanceof ElementRef) return ref.array.elemVt === vt;
	if (ref instanceof FieldRef) return ref.udt.type.fields[ref.index]?.vt === vt;
	if (ref instanceof FixedStringCell) return vt === VT.String;
	if (ref instanceof ObjectCell) return vt === VT.Object;
	return !(ref instanceof VariantCell);
}

/** Gives back what a variable holds when it goes. This is no VBA read: an As New stays Nothing. */
export function releaseCell(cell: Ref): void {
	if (cell instanceof ScalarCell) return;
	const v = cell instanceof AutoNewCell ? cell.peek() : cell.get();
	if (isHeld(v)) release(v);
}

/** Empties a variable whose cell may still be reached: its object, with its events, goes. */
export function clearCell(cell: Ref): void {
	if (cell instanceof ObjectCell) {
		if (cell.value.v !== null) cell.set(NOTHING);
	} else if (cell instanceof VariantCell) cell.adopt(EMPTY);
	else if (cell instanceof ArrayCell || cell instanceof UdtCell) cell.clear();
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
