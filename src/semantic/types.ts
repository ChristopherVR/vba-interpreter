// Static (declared) types ([MS-VBAL] 2.1, 5.2.3.1): what the binder knows about a symbol or an
// expression before the program runs. Both executors read them to pick Let-coercions, the strict
// overflow flag of the operators (no operand declared Variant) and typed comparisons.
import type { Expression } from '../lang/index';
import type { UdtSymbol } from './symbols';

/** The scalar types a variable can be declared with. */
export type ScalarTypeName =
	| 'Boolean'
	| 'Byte'
	| 'Integer'
	| 'Long'
	| 'LongLong'
	| 'LongPtr'
	| 'Single'
	| 'Double'
	| 'Currency'
	| 'Decimal'
	| 'Date'
	| 'String';

/** `Variant`, and the type of anything the binder cannot type statically. */
export interface VariantType {
	/** Marks the Variant type. */
	readonly kind: 'variant';
}

/** A scalar type: a number, `Boolean`, `Date` or `String` (also an `Enum`, stored as `Long`). */
export interface ScalarType {
	/** Marks a scalar type. */
	readonly kind: 'scalar';
	/** Which scalar type. */
	readonly name: ScalarTypeName;
	/** The `VarType` number ([MS-VBAL] 6.1.1.16), the runtime's `VT.*`. */
	readonly vt: number;
	/** `String * n`: the length expression (a constant expression). */
	readonly fixedLength: Expression | null;
	/** Set when the type is an Enum (stored as Long). */
	readonly enumName: string | null;
}

/** `Object`, a class of the project, or a host type (`Range`, `Excel.Worksheet`). */
export interface ObjectType {
	/** Marks an object type. */
	readonly kind: 'object';
	/** The type as written; null for `Object`. */
	readonly className: string | null;
	/** The class module of the project it names, when it names one. */
	readonly classModule: string | null;
	/** The name as written when a library qualifies it (`Scripting.Dictionary`). */
	readonly qualifiedName?: string;
	/** Exact host-registered type name for a plain Basic data structure. */
	readonly dataStruct?: string;
}

/** A user-defined type (`Type ... End Type`). */
export interface UdtType {
	/** Marks a user-defined type. */
	readonly kind: 'udt';
	/** The type's declaration. */
	readonly udt: UdtSymbol;
}

/** An array type. */
export interface ArrayType {
	/** Marks an array type. */
	readonly kind: 'array';
	/** The type of each element. */
	readonly element: StaticType;
	/** The number of dimensions when declared with bounds; null for a dynamic array. */
	readonly rank: number | null;
	/** Declared with bounds (`Dim a(3)`): cannot be ReDimmed. */
	readonly fixed: boolean;
}

/** The type the binder knows for a symbol or expression before the program runs. */
export type StaticType = VariantType | ScalarType | ObjectType | UdtType | ArrayType;

const VTS: Readonly<Record<ScalarTypeName, number>> = {
	Boolean: 11,
	Byte: 17,
	Integer: 2,
	Long: 3,
	LongLong: 20,
	LongPtr: 20,
	Single: 4,
	Double: 5,
	Currency: 6,
	Decimal: 14,
	Date: 7,
	String: 8,
};

/** The Variant type. */
export const VARIANT: VariantType = Object.freeze({ kind: 'variant' });
/** The plain `Object` type: an object of no known class. */
export const OBJECT: ObjectType = Object.freeze({
	kind: 'object',
	className: null,
	classModule: null,
});

const scalars = new Map<ScalarTypeName, ScalarType>();

/** The scalar type of a name (shared instances for the plain types). */
export function scalarType(
	name: ScalarTypeName,
	fixedLength: Expression | null = null,
	enumName: string | null = null,
): ScalarType {
	if (fixedLength === null && enumName === null) {
		let t = scalars.get(name);
		if (!t) {
			t = Object.freeze({ kind: 'scalar', name, vt: VTS[name], fixedLength, enumName });
			scalars.set(name, t);
		}
		return t;
	}
	return Object.freeze({ kind: 'scalar', name, vt: VTS[name], fixedLength, enumName });
}

/** `VarType` number of a scalar type name. */
export const vtOfScalar = (name: ScalarTypeName): number => VTS[name];

/** True when the type is Variant: operators then use VBA's Variant rules (no strict overflow). */
export const isVariant = (t: StaticType): boolean => t.kind === 'variant';

/**
 * The `VarType` an executor coerces stores to: a scalar's VT, 9 for objects, 36 for UDTs, 12
 * (Variant) for Variants and arrays.
 */
export function storageVt(t: StaticType): number {
	switch (t.kind) {
		case 'scalar':
			return t.vt;
		case 'object':
			return 9;
		case 'udt':
			return 36;
		default:
			return 12;
	}
}

/** The scalar type names a `DefType` statement or a type suffix maps to. */
export const SUFFIX_TYPES: Readonly<Record<string, ScalarTypeName>> = {
	'%': 'Integer',
	'&': 'Long',
	'^': 'LongLong',
	'!': 'Single',
	'#': 'Double',
	'@': 'Currency',
	$: 'String',
};

/** Ranks numeric types for the result type of an arithmetic operator ([MS-VBAL] 5.6.9.3). */
const NUMERIC_RANK: Readonly<Partial<Record<ScalarTypeName, number>>> = {
	Byte: 1,
	Boolean: 2,
	Integer: 2,
	Long: 3,
	LongLong: 4,
	LongPtr: 4,
	Currency: 5,
	Single: 6,
	Double: 7,
	Date: 8,
	Decimal: 9,
};

/** An approximate result type of `a op b` for two declared scalar operands. */
export function widerScalar(a: ScalarType, b: ScalarType): ScalarType {
	const ra = NUMERIC_RANK[a.name] ?? 7;
	const rb = NUMERIC_RANK[b.name] ?? 7;
	const name = ra >= rb ? a.name : b.name;
	return scalarType(name === 'Boolean' ? 'Integer' : name === 'String' ? 'Double' : name);
}
