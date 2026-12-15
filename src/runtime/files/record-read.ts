// Get: a variable read back from the bytes of a Binary or Random file, in the layout binary.ts
// writes. A read past the end reads zeros and sets EOF, as Excel does.
import { VbaRuntimeError, notSupported } from '../errors';
import { checkArraySize, checkStringLength } from '../limits';
import type { VbaSession } from '../session';
import {
	EMPTY,
	NULL,
	vArr,
	vBool,
	vByte,
	vCur,
	vDate,
	vDbl,
	vErr,
	vInt,
	vLLng,
	vLng,
	vSng,
	vStr,
	vUdt,
	type Value,
} from '../value';
import { decodeAnsi, type OpenFile } from './open-file';
import {
	SCALAR_BYTES,
	elementShape,
	fieldShape,
	hasArrayDescriptor,
	type RecordShape,
} from './record-shape';

export class Reader {
	/** A read went past the end: the missing bytes read as zeros (Excel), and EOF turns True. */
	short = false;
	constructor(
		private readonly f: OpenFile,
		public at: number,
		private readonly session: VbaSession,
	) {}
	take(n: number): DataView {
		const b = new Uint8Array(n);
		if (this.at + n > this.f.size) this.short = true;
		const end = Math.min(this.f.size, this.at + n);
		if (end > this.at) b.set(this.f.bytes.subarray(this.at, end));
		this.at += n;
		return new DataView(b.buffer);
	}
	text(n: number): string {
		const d = this.take(n);
		return decodeAnsi(new Uint8Array(d.buffer), this.f.ansiCodePage, this.session);
	}
}

function getScalar(r: Reader, vt: number): Value {
	switch (vt) {
		case 2:
			return vInt(r.take(2).getInt16(0, true));
		case 11:
			return vBool(r.take(2).getInt16(0, true) !== 0);
		case 3:
			return vLng(r.take(4).getInt32(0, true));
		case 10:
			return vErr(r.take(4).getInt32(0, true));
		case 4:
			return vSng(r.take(4).getFloat32(0, true));
		case 5:
			return vDbl(r.take(8).getFloat64(0, true));
		case 7:
			return vDate(r.take(8).getFloat64(0, true));
		case 6:
			return vCur(r.take(8).getBigInt64(0, true));
		case 20:
			return vLLng(r.take(8).getBigInt64(0, true));
		case 17:
			return vByte(r.take(1).getUint8(0));
		default:
			return notSupported('Get of a value of this type');
	}
}

export function getValue(
	s: VbaSession,
	r: Reader,
	current: Value,
	shape: RecordShape,
	top: boolean,
	binary: boolean,
): Value {
	if (shape.variant) {
		const vt = r.take(2).getInt16(0, true);
		if (vt === 0) return EMPTY;
		if (vt === 1) return NULL;
		if (vt === 8) return vStr(r.text(r.take(2).getUint16(0, true)));
		if (SCALAR_BYTES[vt] === undefined) throw new VbaRuntimeError(458);
		return getScalar(r, vt);
	}
	switch (current.vt) {
		case 8: {
			if (shape.fixedLength !== undefined) {
				checkStringLength(shape.fixedLength, s.limits);
				return vStr(r.text(shape.fixedLength).padEnd(shape.fixedLength));
			}
			const n = top && binary ? current.v.length : r.take(2).getUint16(0, true);
			return vStr(r.text(n));
		}
		case 36: {
			const u = current.v;
			u.type.fields.forEach((f, i) => {
				u.values[i] = getValue(s, r, u.values[i] as Value, fieldShape(f), false, binary);
			});
			return vUdt(u);
		}
		case 8192: {
			const a = current.v;
			if (hasArrayDescriptor(a, top, binary)) {
				const rank = r.take(2).getInt16(0, true);
				checkArraySize(0, rank, s.limits);
				const bounds = [];
				for (let i = 0; i < rank; i++) {
					const d = r.take(8);
					const lo = d.getInt32(4, true);
					bounds.push({ lo, hi: lo + d.getInt32(0, true) - 1 });
				}
				a.redim(bounds);
			}
			const element = elementShape(a);
			const slots = a.slots;
			for (let i = 0; i < slots.length; i++)
				slots[i] = getValue(s, r, slots[i] as Value, element, false, binary);
			return vArr(a);
		}
		case 9:
			throw new VbaRuntimeError(13);
		default:
			return getScalar(r, current.vt);
	}
}
