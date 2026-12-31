// The VBA value model ([MS-VBAL] 2.1, 5.5): every value both executors pass around is one of
// these plain, immutable tagged objects. The tag `vt` is the `VarType` number, so `VarType(x)` and
// `TypeName(x)` read it directly. Arrays and UDTs are mutable containers held by a value; they are
// copied on assignment (`copyValue`), never shared.
import type { VbaArray } from './array';
import { combine } from './date-serial';
import { VbaRuntimeError } from './errors';
import type { VbaObject } from './host';
import type { Udt } from './udt';

/** `VbVarType` numbers ([MS-VBAL] 6.1.1.16). */
export const VT = {
	/** `vbEmpty`: an uninitialised Variant. */
	Empty: 0,
	/** `vbNull`: no valid data. */
	Null: 1,
	/** `vbInteger`. */
	Integer: 2,
	/** `vbLong`. */
	Long: 3,
	/** `vbSingle`. */
	Single: 4,
	/** `vbDouble`. */
	Double: 5,
	/** `vbCurrency`. */
	Currency: 6,
	/** `vbDate`. */
	Date: 7,
	/** `vbString`. */
	String: 8,
	/** `vbObject`: an object reference, `Nothing` included. */
	Object: 9,
	/** `vbError`: an Error value (`CVErr`). */
	Error: 10,
	/** `vbBoolean`. */
	Boolean: 11,
	/** `vbVariant`: the declared type Variant (8204 is a Variant array); no value has it. */
	Variant: 12,
	/** `vbDataObject`: not produced by this runtime. */
	DataObject: 13,
	/** `vbDecimal`. */
	Decimal: 14,
	/** `vbByte`. */
	Byte: 17,
	/** `vbLongLong`. */
	LongLong: 20,
	/** `vbUserDefinedType`. */
	UserDefinedType: 36,
	/** `vbArray`: added to the element type of an array. */
	Array: 8192,
} as const;

/** The Empty value (`vt` 0): an uninitialised Variant. */
export type VEmpty = { readonly vt: 0 };
/** The Null value (`vt` 1): a Variant holding no valid data. */
export type VNull = { readonly vt: 1 };
/**
 * An Integer (`vt` 2): a 16-bit signed whole number in `v`. Integer, Long, Single, Double, Date
 * (OLE serial) and Byte hold a JS number.
 */
export type VInt = { readonly vt: 2; readonly v: number };
/** A Long (`vt` 3): a 32-bit signed whole number in `v`. */
export type VLng = { readonly vt: 3; readonly v: number };
/** A Single (`vt` 4): a 32-bit float in `v`, already rounded with `Math.fround`. */
export type VSng = { readonly vt: 4; readonly v: number };
/** A Double (`vt` 5): a 64-bit float in `v`. */
export type VDbl = { readonly vt: 5; readonly v: number };
/** A Currency (`vt` 6): an exact 64-bit integer count of ten-thousandths in `v`. */
export type VCur = { readonly vt: 6; readonly v: bigint };
/**
 * A Date (`vt` 7): an OLE date serial in `v` (whole days since 30 December 1899, with the time
 * of day as the fraction).
 */
export type VDate = { readonly vt: 7; readonly v: number };
/** A String (`vt` 8): full UTF-16 units in `v`, and the final byte of an odd-length BSTR. */
export type VStr = { readonly vt: 8; readonly v: string; readonly tailByte?: number };
/** An object reference (`vt` 9) in `v`; `null` is `Nothing`. */
export type VObj = { readonly vt: 9; readonly v: VbaObject | null };
/** An Error value (`vt` 10, `CVErr`): a standard error code in `v`, or an HRESULT for `Missing`. */
export type VErr = { readonly vt: 10; readonly v: number };
/** A Boolean (`vt` 11) in `v`. */
export type VBool = { readonly vt: 11; readonly v: boolean };
/**
 * A Decimal (`vt` 14): the value is `v / 10^s`, with the absolute value of `v` less than 2^96 and
 * `s` (the scale) from 0 to 28.
 */
export type VDec = { readonly vt: 14; readonly v: bigint; readonly s: number };
/** A Byte (`vt` 17): a whole number from 0 to 255 in `v`. */
export type VByte = { readonly vt: 17; readonly v: number };
/** A LongLong (`vt` 20): a 64-bit signed integer in `v`. */
export type VLLng = { readonly vt: 20; readonly v: bigint };
/** A user-defined type value (`vt` 36): the mutable record in `v`, copied on assignment. */
export type VUdt = { readonly vt: 36; readonly v: Udt };
/**
 * An array (`vt` 8192, the `vbArray` flag): the mutable array in `v`, copied on assignment. The
 * element type lives on the array, not in `vt`.
 */
export type VArr = { readonly vt: 8192; readonly v: VbaArray };

/**
 * Any VBA value: a Variant. Each member is a plain, immutable object tagged by `vt`, its `VarType`
 * number (see {@link VT}), with the payload in `v`. Build literals with the `v...` constructors
 * and the {@link EMPTY}, {@link NULL}, {@link NOTHING}, {@link TRUE}, {@link FALSE} and
 * {@link MISSING} constants.
 */
export type Value =
	| VEmpty
	| VNull
	| VInt
	| VLng
	| VSng
	| VDbl
	| VCur
	| VDate
	| VStr
	| VObj
	| VErr
	| VBool
	| VDec
	| VByte
	| VLLng
	| VUdt
	| VArr;

/** The numeric value types. */
export type VNum = VInt | VLng | VSng | VDbl | VCur | VDate | VDec | VByte | VLLng;

/** The shared Empty value. */
export const EMPTY: VEmpty = Object.freeze({ vt: 0 });
/** The shared Null value. */
export const NULL: VNull = Object.freeze({ vt: 1 });
/** The object reference `Nothing`. */
export const NOTHING: VObj = Object.freeze({ vt: 9, v: null });
/** The Boolean `True` (VBA's `True` is -1 when converted to a number). */
export const TRUE: VBool = Object.freeze({ vt: 11, v: true });
/** The Boolean `False`. */
export const FALSE: VBool = Object.freeze({ vt: 11, v: false });
/** The zero-length String `""`. */
export const EMPTY_STR: VStr = Object.freeze({ vt: 8, v: '' });
/**
 * The null String: `vbNullString` and a String nothing was assigned to. It equals `""` everywhere;
 * only `StrPtr`, which gives 0 for it, tells this one object apart.
 */
export const NULL_STR: VStr = Object.freeze({ vt: 8, v: '' });
/** DISP_E_PARAMNOTFOUND: the value of an omitted optional Variant parameter (`IsMissing`). */
export const MISSING_CODE = -2147352572;
/** The Error value an omitted optional Variant parameter holds; `IsMissing` is true for it. */
export const MISSING: VErr = Object.freeze({ vt: 10, v: MISSING_CODE });

/** The number an Error value shows and converts to: 448 for a missing argument (Excel). */
export const errorNumber = (v: VErr): number => (v.v === MISSING_CODE ? 448 : v.v);

// Constructors. They do not range-check: executors use them for literals and trusted results;
// conversions (`coerce.ts`) validate.
/** An Integer value. */
export const vInt = (v: number): VInt => ({ vt: 2, v });
/** A Long value. */
export const vLng = (v: number): VLng => ({ vt: 3, v });
/** A Single value; the number is rounded to single precision. */
export const vSng = (v: number): VSng => ({ vt: 4, v: Math.fround(v) });
/** A Double value. */
export const vDbl = (v: number): VDbl => ({ vt: 5, v });
/** A Currency from its scaled count of ten-thousandths. */
export const vCur = (v: bigint): VCur => ({ vt: 6, v });
/** A Date value from an OLE date serial. */
export const vDate = (v: number): VDate => ({ vt: 7, v });
/** A String value. */
export const vStr = (v: string): VStr => ({ vt: 8, v });
/** An object reference; `null` gives the shared {@link NOTHING}. */
export const vObj = (v: VbaObject | null): VObj => (v === null ? NOTHING : { vt: 9, v });
/** An Error value (as `CVErr` returns) with the given code. */
export const vErr = (v: number): VErr => ({ vt: 10, v });
/** A Boolean value: the shared {@link TRUE} or {@link FALSE}. */
export const vBool = (v: boolean): VBool => (v ? TRUE : FALSE);
/** A Decimal value `v / 10^s` (scale `s`, default 0). */
export const vDec = (v: bigint, s = 0): VDec => ({ vt: 14, v, s });
/** A Byte value. */
export const vByte = (v: number): VByte => ({ vt: 17, v });
/** A LongLong value. */
export const vLLng = (v: bigint): VLLng => ({ vt: 20, v });
/** An array value wrapping a {@link VbaArray}. The array is not copied. */
export const vArr = (v: VbaArray): VArr => ({ vt: 8192, v });
/** A user-defined type value wrapping a {@link Udt}. The record is not copied. */
export const vUdt = (v: Udt): VUdt => ({ vt: 36, v });

const VALUE_TYPES: ReadonlySet<number> = new Set([
	0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 17, 20, 36, 8192,
]);

/** True for a runtime `Value` (an object with a known `vt`). */
export const isValue = (x: unknown): x is Value =>
	typeof x === 'object' && x !== null && VALUE_TYPES.has((x as { vt?: unknown }).vt as number);

/**
 * Converts a plain JS value (number, string, boolean, bigint, Date, null, undefined) to a Variant;
 * a `Value` passes through. Anything else raises error 458 (a type VBA cannot hold). A Date reads
 * as local time in the given time zone (minutes east of UTC; default the machine's).
 */
export function fromJs(value: unknown, utcOffset?: (instant: Date) => number): Value {
	if (value === undefined) return EMPTY;
	if (value === null) return NULL;
	if (typeof value === 'number') {
		return Number.isInteger(value) && value >= -2147483648 && value <= 2147483647
			? value >= -32768 && value <= 32767
				? vInt(value)
				: vLng(value)
			: vDbl(value);
	}
	if (typeof value === 'string') return vStr(value);
	if (typeof value === 'boolean') return vBool(value);
	if (typeof value === 'bigint') {
		if (value !== BigInt.asIntN(64, value)) throw new VbaRuntimeError(6);
		return vLLng(value);
	}
	if (value instanceof Date) return vDate(jsDateToSerial(value, utcOffset?.(value)));
	if (isValue(value)) return value;
	throw new VbaRuntimeError(458);
}

/**
 * The local calendar time of a JS Date as an OLE serial, in a time zone `offset` minutes east of
 * UTC (default: the machine's). Milliseconds are dropped, as the VBA clock functions do.
 */
export function jsDateToSerial(d: Date, offset: number = -d.getTimezoneOffset()): number {
	const t = d.getTime() + offset * 60_000;
	const day = Math.floor(t / 86_400_000);
	const seconds = Math.floor((t - day * 86_400_000) / 1000);
	return combine(day + 25_569, seconds / 86_400);
}

/** True when an optional argument was supplied (not `undefined` and not `Missing`). */
export const given = (v: Value | undefined): v is Value =>
	v !== undefined && !(v.vt === 10 && v.v === MISSING_CODE);
