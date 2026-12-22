// Get: a variable read back from the bytes of a Binary or Random file, in the layout binary.ts
// writes. A read past the end reads zeros and sets EOF, as Excel does.
import { VbaArray, type Bound } from '../array';
import { VbaRuntimeError } from '../errors';
import { checkArraySize, checkStringLength } from '../limits';
import { scalarFrom } from '../scalar-bytes';
import type { VbaSession } from '../session';
import { EMPTY, NULL, vArr, vStr, vUdt, type Value } from '../value';
import { decodeAnsi, type OpenFile } from './open-file';
import {
	MAX_NESTING,
	SCALAR_BYTES,
	elementShape,
	fieldShape,
	hasArrayDescriptor,
	type RecordShape,
} from './record-shape';

export class Reader {
	/** A read went past the end: the missing bytes read as zeros (Excel), and EOF turns True. */
	short = false;
	/** Arrays in Variants open around the value being read. */
	nesting = 0;
	constructor(
		private readonly f: OpenFile,
		public at: number,
		private readonly session: VbaSession,
	) {}
	/** Bytes up to the end of the file. */
	get left(): number {
		return Math.max(0, this.f.size - this.at);
	}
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

const getScalar = (r: Reader, vt: number): Value =>
	scalarFrom(r.take(SCALAR_BYTES[vt] ?? 0), 0, vt);

/** The rank, counts and lower bounds written before an array's elements. */
function getBounds(s: VbaSession, r: Reader): Bound[] {
	const rank = r.take(2).getInt16(0, true);
	checkArraySize(0, rank, s.limits);
	const bounds: Bound[] = [];
	for (let i = 0; i < rank; i++) {
		const d = r.take(8);
		const lo = d.getInt32(4, true);
		bounds.push({ lo, hi: lo + d.getInt32(0, true) - 1 });
	}
	return bounds;
}

/** An array in a Variant. Its bounds are the file's, so it must have the bytes it claims. */
function getHeldArray(s: VbaSession, r: Reader, elemVt: number, binary: boolean): Value {
	const least = elemVt === 12 || elemVt === 8 ? 2 : SCALAR_BYTES[elemVt];
	if (least === undefined) throw new VbaRuntimeError(458);
	if (++r.nesting > MAX_NESTING) throw new VbaRuntimeError(28);
	const bounds = getBounds(s, r);
	const count = bounds.reduce((n, b) => n * (b.hi - b.lo + 1), 1);
	if (bounds.length > 0 && count * least > r.left) throw new VbaRuntimeError(62);
	const a = new VbaArray(elemVt, bounds, { env: s });
	const { slots } = a;
	const element = elementShape(a);
	for (let i = 0; i < slots.length; i++)
		slots[i] = getValue(s, r, slots[i] as Value, element, false, binary);
	r.nesting--;
	return vArr(a);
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
		if ((vt & 0x2000) !== 0) return getHeldArray(s, r, vt & 0xfff, binary);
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
			if (hasArrayDescriptor(a, top, binary)) a.redim(getBounds(s, r));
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
