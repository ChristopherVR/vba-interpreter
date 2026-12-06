// The value a variable or array element of each declared type starts with ([MS-VBAL] 5.2.3.1.4,
// 5.4.3.3): zero of its numeric type, "" for a String, False, Nothing, or Empty for a Variant.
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
