// Scalars as the little-endian bytes VBA keeps them in, in files (Get, Put) and records (LSet).
import { notSupported } from './errors';
import {
	vBool,
	vByte,
	vCur,
	vDate,
	vDbl,
	vDec,
	vErr,
	vInt,
	vLLng,
	vLng,
	vSng,
	type Value,
} from './value';

/** The bytes each scalar type takes. A Decimal is the 16-byte OLE DECIMAL struct (wReserved, scale, sign, 96 bits). */
export const SCALAR_BYTES: Readonly<Record<number, number>> = {
	2: 2,
	3: 4,
	4: 4,
	5: 8,
	6: 8,
	7: 8,
	10: 4,
	11: 2,
	14: 16,
	17: 1,
	20: 8,
};

/** Writes a scalar at `at`; error 445 for a value that is not one. */
export function scalarInto(d: DataView, at: number, v: Value): void {
	switch (v.vt) {
		case 2:
			return d.setInt16(at, v.v, true);
		case 11:
			return d.setInt16(at, v.v ? -1 : 0, true);
		case 3:
		case 10:
			return d.setInt32(at, v.v, true);
		case 4:
			return d.setFloat32(at, v.v, true);
		case 5:
		case 7:
			return d.setFloat64(at, v.v, true);
		case 6:
		case 20:
			return d.setBigInt64(at, v.v, true);
		case 17:
			return d.setUint8(at, v.v);
		case 14: {
			const magnitude = v.v < 0n ? -v.v : v.v;
			d.setUint16(at, 14, true);
			d.setUint8(at + 2, v.s);
			d.setUint8(at + 3, v.v < 0n ? 0x80 : 0);
			d.setUint32(at + 4, Number(magnitude >> 64n), true);
			return d.setBigUint64(at + 8, magnitude & 0xffffffffffffffffn, true);
		}
		default:
			return notSupported('Get/Put of a value of this type');
	}
}

/** Reads the scalar of type `vt` at `at`. */
export function scalarFrom(d: DataView, at: number, vt: number): Value {
	switch (vt) {
		case 2:
			return vInt(d.getInt16(at, true));
		case 11:
			return vBool(d.getInt16(at, true) !== 0);
		case 3:
			return vLng(d.getInt32(at, true));
		case 10:
			return vErr(d.getInt32(at, true));
		case 4:
			return vSng(d.getFloat32(at, true));
		case 5:
			return vDbl(d.getFloat64(at, true));
		case 7:
			return vDate(d.getFloat64(at, true));
		case 6:
			return vCur(d.getBigInt64(at, true));
		case 20:
			return vLLng(d.getBigInt64(at, true));
		case 17:
			return vByte(d.getUint8(at));
		case 14: {
			const magnitude = (BigInt(d.getUint32(at + 4, true)) << 64n) | d.getBigUint64(at + 8, true);
			// A Decimal has at most 28 decimal places, whatever the file says.
			const scale = Math.min(d.getUint8(at + 2), 28);
			return vDec(d.getUint8(at + 3) & 0x80 ? -magnitude : magnitude, scale);
		}
		default:
			return notSupported('Get of a value of this type');
	}
}
