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
	Empty: 0,
	Null: 1,
	Integer: 2,
	Long: 3,
	Single: 4,
	Double: 5,
	Currency: 6,
	Date: 7,
	String: 8,
	Object: 9,
	Error: 10,
	Boolean: 11,
	Variant: 12,
	DataObject: 13,
	Decimal: 14,
	Byte: 17,
	LongLong: 20,
	UserDefinedType: 36,
	Array: 8192,
} as const;

export type VEmpty = { readonly vt: 0 };
export type VNull = { readonly vt: 1 };
/** Integer (16-bit), Long (32-bit), Single, Double, Date (OLE serial) and Byte hold a JS number. */
export type VInt = { readonly vt: 2; readonly v: number };
export type VLng = { readonly vt: 3; readonly v: number };
export type VSng = { readonly vt: 4; readonly v: number };
export type VDbl = { readonly vt: 5; readonly v: number };
/** Currency: an exact 64-bit integer count of ten-thousandths. */
export type VCur = { readonly vt: 6; readonly v: bigint };
export type VDate = { readonly vt: 7; readonly v: number };
export type VStr = { readonly vt: 8; readonly v: string };
/** An object reference; `null` is `Nothing`. */
export type VObj = { readonly vt: 9; readonly v: VbaObject | null };
/** An Error value (`CVErr`): a standard error code, or a full HRESULT for `Missing`. */
export type VErr = { readonly vt: 10; readonly v: number };
export type VBool = { readonly vt: 11; readonly v: boolean };
/** Decimal: `m / 10^s` with |m| < 2^96 and 0 <= s <= 28. */
export type VDec = { readonly vt: 14; readonly v: bigint; readonly s: number };
export type VByte = { readonly vt: 17; readonly v: number };
export type VLLng = { readonly vt: 20; readonly v: bigint };
export type VUdt = { readonly vt: 36; readonly v: Udt };
export type VArr = { readonly vt: 8192; readonly v: VbaArray };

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

export const EMPTY: VEmpty = Object.freeze({ vt: 0 });
export const NULL: VNull = Object.freeze({ vt: 1 });
export const NOTHING: VObj = Object.freeze({ vt: 9, v: null });
export const TRUE: VBool = Object.freeze({ vt: 11, v: true });
export const FALSE: VBool = Object.freeze({ vt: 11, v: false });
export const EMPTY_STR: VStr = Object.freeze({ vt: 8, v: '' });
/** DISP_E_PARAMNOTFOUND: the value of an omitted optional Variant parameter (`IsMissing`). */
export const MISSING_CODE = -2147352572;
export const MISSING: VErr = Object.freeze({ vt: 10, v: MISSING_CODE });

// Constructors. They do not range-check: executors use them for literals and trusted results;
// conversions (`coerce.ts`) validate.
export const vInt = (v: number): VInt => ({ vt: 2, v });
export const vLng = (v: number): VLng => ({ vt: 3, v });
export const vSng = (v: number): VSng => ({ vt: 4, v: Math.fround(v) });
export const vDbl = (v: number): VDbl => ({ vt: 5, v });
/** A Currency from its scaled count of ten-thousandths. */
export const vCur = (v: bigint): VCur => ({ vt: 6, v });
export const vDate = (v: number): VDate => ({ vt: 7, v });
export const vStr = (v: string): VStr => ({ vt: 8, v });
export const vObj = (v: VbaObject | null): VObj => (v === null ? NOTHING : { vt: 9, v });
export const vErr = (v: number): VErr => ({ vt: 10, v });
export const vBool = (v: boolean): VBool => (v ? TRUE : FALSE);
export const vDec = (v: bigint, s = 0): VDec => ({ vt: 14, v, s });
export const vByte = (v: number): VByte => ({ vt: 17, v });
export const vLLng = (v: bigint): VLLng => ({ vt: 20, v });
export const vArr = (v: VbaArray): VArr => ({ vt: 8192, v });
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
