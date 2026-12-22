// User-defined types ([MS-VBAL] 5.2.3.3): records with value semantics. A `UdtType` is built once
// per `Type` declaration; each value is a `Udt` whose fields are coerced to their declared types.
import type { VbaArray } from './array';
import { defaultFor } from './default-value';
import { fixedInit, fixLen, letAs } from './coerce';
import { ARRAY_WEIGHT, copyValue, RECORD_WEIGHT, type CopySlots } from './copy';
import { chargeWork, DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { Holder } from './holder';
import { checkFixedLength, checkNestedSize } from './limits';
import { VT, vStr, vUdt, type Value } from './value';

/** One field of a user-defined type, as a {@link UdtType} declares it. */
export interface UdtField {
	/** The field name; lookups ignore case. */
	readonly name: string;
	/** A `VT.*` scalar, `VT.Variant`, `VT.Object`, `VT.UserDefinedType` or `VT.Array`. */
	readonly vt: number;
	/** `String * n`. */
	readonly fixedLength?: number;
	/** The nested type of a UDT field, or of the elements of an array field. */
	readonly type?: UdtType;
	/** Builds the initial array of an array field (`a(1 To 3) As Long`). */
	readonly array?: () => VbaArray;
	/** The elements that array starts with, for the size of the record (default 0). */
	readonly count?: number;
	/** The `VT.*` type of the elements of an array field, when it is known. */
	readonly elementVt?: number;
	/** Checks an object stored in an `As Class` field, or gives the interface it is held by. */
	readonly cast?: (v: Value) => Value;
	/** `As New Class`: makes the object a read finds missing. */
	readonly create?: () => Value;
}

/**
 * A user-defined type ([MS-VBAL] 5.2.3.3), built once per `Type` declaration. Its values are
 * {@link Udt} records made by `create`. See also {@link defineUdt}.
 */
export class UdtType {
	private readonly index = new Map<string, number>();
	/**
	 * The elements a value of the type holds, nested records and arrays included: known from the
	 * declarations, so a record too large to create is refused before any of it is built.
	 */
	readonly size: number;
	/** Whether a field, or one nested in it, can hold an object: others need no counting. */
	readonly holds: boolean;
	/**
	 * The first value of each `String * n` field, shared by every record: NUL characters (Asc 0),
	 * as in Office; assignment pads with spaces (fixLen).
	 */
	private readonly blanks: (Value | undefined)[];

	/** @param env the regional settings field assignments coerce with. */
	constructor(
		/** The type name. */
		readonly name: string,
		/** The fields, in declaration order. */
		readonly fields: readonly UdtField[],
		readonly env: VbaEnv = DEFAULT_ENV,
	) {
		let size = RECORD_WEIGHT;
		fields.forEach((f, i) => {
			this.index.set(f.name.toLowerCase(), i);
			if (f.fixedLength !== undefined) checkFixedLength(f.fixedLength, env.limits);
			size += fieldSize(f);
		});
		this.size = size;
		this.holds = fields.some(fieldHolds);
		this.blanks = fields.map((f) =>
			f.vt === VT.String && f.fixedLength !== undefined
				? vStr(fixedInit(f.fixedLength))
				: undefined,
		);
	}

	/** The position of a field (case-insensitive); error 438 when there is none. */
	fieldIndex(name: string): number {
		const i = this.index.get(name.toLowerCase());
		if (i === undefined) throw new VbaRuntimeError(438);
		return i;
	}

	/** A new value with every field at its default; error 7 when the type is too large. */
	create(): Udt {
		checkNestedSize(this.size, this.env.limits);
		return new Udt(
			this,
			this.fields.map((f, i) => this.blanks[i] ?? initial(f)),
		);
	}
}

/** The elements a field adds to its record. */
function fieldSize(f: UdtField): number {
	if (f.vt === VT.UserDefinedType && f.type) return f.type.size;
	if (f.vt === VT.Array) return ARRAY_WEIGHT + (f.count ?? 0) * (f.type?.size ?? 1);
	return 1;
}

function fieldHolds(f: UdtField): boolean {
	const vt = f.vt === VT.Array ? f.elementVt : f.vt;
	if (f.type) return f.type.holds;
	return vt === undefined || vt === VT.Variant || vt === VT.Object || vt === VT.UserDefinedType;
}

function initial(f: UdtField): Value {
	if (f.vt === VT.UserDefinedType && f.type) return vUdt(f.type.create());
	if (f.vt === VT.Array && f.array) return { vt: 8192, v: f.array() };
	return defaultFor(f.vt);
}

const NONE: readonly Value[] = [];

/**
 * A value of a user-defined type: a mutable record with value semantics. Stores copy it (see
 * {@link copyValue}); fields are coerced to their declared types.
 */
export class Udt extends Holder implements CopySlots {
	constructor(
		/** The record's type. */
		readonly type: UdtType,
		/** The field values, in the order of `type.fields`. */
		readonly values: Value[],
	) {
		super();
	}

	/** Reads a field by name (any case); error 438 when the type has no such field. */
	get(field: string): Value {
		return this.values[this.type.fieldIndex(field)] as Value;
	}

	/** Stores a field, coerced to its declared type (copying arrays and UDTs). */
	set(field: string, value: Value): void {
		const i = this.type.fieldIndex(field);
		const f = this.type.fields[i] as UdtField;
		const old = this.values[i] as Value;
		if (old.vt === 36 && value.vt === 36 && value.v.type === old.v.type)
			return assignRecord(old.v, value.v);
		this.put(i, coerceField(f, old, value, this.type.env));
	}

	/** A deep copy (array and UDT fields are copied too). */
	copy(): Udt {
		return (copyValue({ vt: 36, v: this }) as { v: Udt }).v;
	}

	/** A copy sharing the field values (copy.ts copies the nested ones). */
	shallowCopy(): Udt {
		return new Udt(this.type, this.values.slice());
	}

	get env(): VbaEnv {
		return this.type.env;
	}

	get slots(): Value[] {
		return this.values;
	}

	protected override get contents(): readonly Value[] {
		return this.type.holds ? this.values : NONE;
	}
}

/**
 * Assigns a record of the same type field by field. The target stays the same storage, nested
 * records and fixed arrays included: its address (`VarPtr`) and ByRef references to its fields
 * remain good.
 */
export function assignRecord(target: Udt, source: Udt, env: VbaEnv = target.env): void {
	// Depth first, so that what the target held is released in field order.
	const open: { to: Holder; from: readonly Value[]; next: number }[] = [];
	const enter = (to: Holder, from: readonly Value[]): void => {
		chargeWork(env, from.length);
		open.push({ to, from, next: 0 });
	};
	enter(target, source.values);
	for (let top = open.at(-1); top; top = open.at(-1)) {
		const { to, from } = top;
		const i = top.next++;
		if (i >= from.length) {
			open.pop();
			continue;
		}
		const a = to.slots[i] as Value;
		const b = from[i] as Value;
		if (a.vt === 36 && b.vt === 36 && a.v.type === b.v.type) enter(a.v, b.v.values);
		else if (a.vt === 8192 && b.vt === 8192 && sameFixed(a.v, b.v)) enter(a.v, b.v.slots);
		else to.put(i, copyValue(b));
	}
}

const sameBounds = (a: VbaArray, b: VbaArray): boolean =>
	a.rank === b.rank &&
	a.bounds.every((x, i) => x.lo === b.bounds[i]?.lo && x.hi === b.bounds[i]?.hi);

/** A fixed array takes another's elements in place. One in a Variant field may have any shape. */
const sameFixed = (a: VbaArray, b: VbaArray): boolean =>
	a.fixed &&
	b.fixed &&
	a.elemVt === b.elemVt &&
	a.fixedStringLength === b.fixedStringLength &&
	sameBounds(a, b);

/**
 * An array field takes a whole array of its element type; a fixed-size field (`a(1 To 3) As Long`)
 * keeps its shape, so only an array of the same type and bounds replaces its elements.
 */
function arrayField(current: Value, value: Value): Value {
	if (value.vt !== 8192) throw new VbaRuntimeError(13);
	if (current.vt !== 8192) return copyValue(value);
	const now = current.v;
	const next = value.v;
	if (now.elemVt !== VT.Variant && next.elemVt !== now.elemVt) throw new VbaRuntimeError(13);
	if (!now.fixed) return { vt: 8192, v: next.copy(true) };
	if (!sameBounds(now, next)) throw new VbaRuntimeError(13);
	const out = now.shallowCopy();
	next.copy().data.forEach((v, i) => out.put(i, v));
	return { vt: 8192, v: out };
}

function coerceField(f: UdtField, current: Value, value: Value, env: VbaEnv): Value {
	switch (f.vt) {
		case VT.Variant:
			return copyValue(value);
		case VT.Object:
			if (value.vt !== 9) throw new VbaRuntimeError(424);
			return f.cast ? f.cast(value) : value;
		case VT.UserDefinedType:
			if (value.vt !== 36 || (f.type && value.v.type !== f.type)) throw new VbaRuntimeError(13);
			return copyValue(value);
		case VT.Array:
			return arrayField(current, value);
		case VT.String: {
			const s = letAs(VT.String, value, env);
			return f.fixedLength === undefined || s.vt !== 8 ? s : vStr(fixLen(s.v, f.fixedLength));
		}
		default:
			return letAs(f.vt, value, env);
	}
}

/** Declares a UDT: `defineUdt('Point', [{ name: 'X', vt: VT.Long }, ...])`. */
export const defineUdt = (
	name: string,
	fields: readonly UdtField[],
	env: VbaEnv = DEFAULT_ENV,
): UdtType => new UdtType(name, fields, env);
