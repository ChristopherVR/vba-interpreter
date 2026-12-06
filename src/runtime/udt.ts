// User-defined types ([MS-VBAL] 5.2.3.3): records with value semantics. A `UdtType` is built once
// per `Type` declaration; each value is a `Udt` whose fields are coerced to their declared types.
import { defaultFor, type VbaArray } from './array';
import { fixLen, letAs } from './coerce';
import { copyValue } from './copy';
import { VbaRuntimeError } from './errors';
import { VT, vStr, vUdt, type Value } from './value';

export interface UdtField {
	readonly name: string;
	/** A `VT.*` scalar, `VT.Variant`, `VT.Object`, `VT.UserDefinedType` or `VT.Array`. */
	readonly vt: number;
	/** `String * n`. */
	readonly fixedLength?: number;
	/** The nested type of a UDT field. */
	readonly type?: UdtType;
	/** Builds the initial array of an array field (`a(1 To 3) As Long`). */
	readonly array?: () => VbaArray;
}

export class UdtType {
	private readonly index = new Map<string, number>();

	constructor(
		readonly name: string,
		readonly fields: readonly UdtField[],
	) {
		fields.forEach((f, i) => this.index.set(f.name.toLowerCase(), i));
	}

	/** The position of a field (case-insensitive); error 438 when there is none. */
	fieldIndex(name: string): number {
		const i = this.index.get(name.toLowerCase());
		if (i === undefined) throw new VbaRuntimeError(438);
		return i;
	}

	/** A new value with every field at its default. */
	create(): Udt {
		return new Udt(
			this,
			this.fields.map((f) => initial(f)),
		);
	}
}

function initial(f: UdtField): Value {
	if (f.vt === VT.UserDefinedType && f.type) return vUdt(f.type.create());
	if (f.vt === VT.Array && f.array) return { vt: 8192, v: f.array() };
	if (f.vt === VT.String && f.fixedLength !== undefined) return vStr(' '.repeat(f.fixedLength));
	return defaultFor(f.vt);
}

export class Udt {
	constructor(
		readonly type: UdtType,
		readonly values: Value[],
	) {}

	get(field: string): Value {
		return this.values[this.type.fieldIndex(field)] as Value;
	}

	/** Stores a field, coerced to its declared type (copying arrays and UDTs). */
	set(field: string, value: Value): void {
		const i = this.type.fieldIndex(field);
		const f = this.type.fields[i] as UdtField;
		this.values[i] = coerceField(f, value);
	}

	copy(): Udt {
		return new Udt(this.type, this.values.map(copyValue));
	}
}

function coerceField(f: UdtField, value: Value): Value {
	switch (f.vt) {
		case VT.Variant:
			return copyValue(value);
		case VT.Object:
			if (value.vt !== 9) throw new VbaRuntimeError(424);
			return value;
		case VT.UserDefinedType:
			if (value.vt !== 36 || (f.type && value.v.type !== f.type)) throw new VbaRuntimeError(13);
			return copyValue(value);
		case VT.Array:
			if (value.vt !== 8192) throw new VbaRuntimeError(13);
			return copyValue(value);
		case VT.String: {
			const s = letAs(VT.String, value);
			return f.fixedLength === undefined || s.vt !== 8 ? s : vStr(fixLen(s.v, f.fixedLength));
		}
		default:
			return letAs(f.vt, value);
	}
}

/** Declares a UDT: `defineUdt('Point', [{ name: 'X', vt: VT.Long }, ...])`. */
export const defineUdt = (name: string, fields: readonly UdtField[]): UdtType =>
	new UdtType(name, fields);
