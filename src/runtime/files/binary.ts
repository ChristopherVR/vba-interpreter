// Get and Put: variables as bytes, the layout VBA documents for Binary and Random files. Numbers
// are little-endian; a Variant starts with its 2-byte VarType; a variable-length string has a 2-byte
// length except at the top level of a Binary file; a dynamic array starts with a descriptor (a
// 2-byte rank, then a 4-byte count and a 4-byte lower bound per dimension).
import type { VbaArray } from '../array';
import { VbaRuntimeError, notSupported } from '../errors';
import type { VbaSession } from '../session';
import type { Udt, UdtField } from '../udt';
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
import { decodeAnsi, encodeAnsi, type OpenFile } from './table';

/** What the executor knows of a Get/Put variable beyond its value. */
export interface RecordShape {
	/** Declared As Variant (or untyped): the VarType is written too. */
	readonly variant: boolean;
	/** `String * n`. */
	readonly fixedLength?: number;
}

const SCALAR_BYTES: Readonly<Record<number, number>> = {
	2: 2,
	3: 4,
	4: 4,
	5: 8,
	6: 8,
	7: 8,
	10: 4,
	11: 2,
	17: 1,
	20: 8,
};

class Writer {
	private chunks: Uint8Array[] = [];
	length = 0;
	push(b: Uint8Array): void {
		this.chunks.push(b);
		this.length += b.length;
	}
	num(size: number, set: (d: DataView) => void): void {
		const b = new Uint8Array(size);
		set(new DataView(b.buffer));
		this.push(b);
	}
	bytes(): Uint8Array {
		const out = new Uint8Array(this.length);
		let at = 0;
		for (const c of this.chunks) {
			out.set(c, at);
			at += c.length;
		}
		return out;
	}
}

function putScalar(w: Writer, v: Value): void {
	switch (v.vt) {
		case 2:
		case 11:
			return w.num(2, (d) => d.setInt16(0, v.vt === 11 ? (v.v ? -1 : 0) : (v.v as number), true));
		case 3:
		case 10:
			return w.num(4, (d) => d.setInt32(0, v.v as number, true));
		case 4:
			return w.num(4, (d) => d.setFloat32(0, v.v, true));
		case 5:
		case 7:
			return w.num(8, (d) => d.setFloat64(0, v.v, true));
		case 6:
		case 20:
			return w.num(8, (d) => d.setBigInt64(0, v.v, true));
		case 17:
			return w.push(Uint8Array.of(v.v));
		default:
			return notSupported(`Get/Put of a ${v.vt === 14 ? 'Decimal' : 'value of this type'}`);
	}
}

function putString(w: Writer, s: string, prefixed: boolean): void {
	if (prefixed) {
		if (s.length > 0xffff) throw new VbaRuntimeError(59);
		w.num(2, (d) => d.setUint16(0, s.length, true));
	}
	w.push(encodeAnsi(s));
}

function putArray(w: Writer, a: VbaArray, descriptor: boolean, binary: boolean): void {
	if (descriptor) {
		w.num(2, (d) => d.setInt16(0, a.rank, true));
		for (let i = 1; i <= a.rank; i++) {
			const lo = a.lbound(i);
			const count = a.ubound(i) - lo + 1;
			w.num(8, (d) => {
				d.setInt32(0, count, true);
				d.setInt32(4, lo, true);
			});
		}
	}
	const element: RecordShape = { variant: a.elemVt === 12 };
	for (const v of a.values()) putValue(w, v, element, false, binary);
}

function putValue(w: Writer, v: Value, shape: RecordShape, top: boolean, binary: boolean): void {
	if (shape.variant) {
		if (v.vt === 9 || v.vt === 36) throw new VbaRuntimeError(13);
		if (v.vt === 8192) return notSupported('Get/Put of an array held in a Variant');
		w.num(2, (d) => d.setInt16(0, v.vt, true));
		if (v.vt === 0 || v.vt === 1) return;
		if (v.vt === 8) return putString(w, v.v, true);
		return putScalar(w, v);
	}
	switch (v.vt) {
		case 8:
			if (shape.fixedLength !== undefined)
				return putString(w, v.v.padEnd(shape.fixedLength).slice(0, shape.fixedLength), false);
			return putString(w, v.v, !(top && binary));
		case 36:
			return putUdt(w, v.v, binary);
		case 8192:
			return putArray(w, v.v, !v.v.fixed, binary);
		case 9:
			throw new VbaRuntimeError(13);
		default:
			return putScalar(w, v);
	}
}

const fieldShape = (f: UdtField): RecordShape => ({
	variant: f.vt === 12,
	...(f.fixedLength !== undefined ? { fixedLength: f.fixedLength } : {}),
});

function putUdt(w: Writer, u: Udt, binary: boolean): void {
	u.type.fields.forEach((f, i) => putValue(w, u.values[i] as Value, fieldShape(f), false, binary));
}

/** The bytes `Put` writes for `v`. */
export function encodeRecord(v: Value, shape: RecordShape, binary: boolean): Uint8Array {
	const w = new Writer();
	putValue(w, v, shape, true, binary);
	return w.bytes();
}

class Reader {
	/** A read went past the end: the missing bytes read as zeros (Excel), and EOF turns True. */
	short = false;
	constructor(
		private readonly f: OpenFile,
		public at: number,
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
		return decodeAnsi(new Uint8Array(d.buffer));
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

function getValue(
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
			if (shape.fixedLength !== undefined) return vStr(r.text(shape.fixedLength));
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
			if (!a.fixed) {
				const rank = r.take(2).getInt16(0, true);
				const bounds = [];
				for (let i = 0; i < rank; i++) {
					const d = r.take(8);
					const lo = d.getInt32(4, true);
					bounds.push({ lo, hi: lo + d.getInt32(0, true) - 1 });
				}
				a.redim(bounds);
			}
			const element: RecordShape = { variant: a.elemVt === 12 };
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

/** Where a Get/Put starts: the record (Random) or 1-based byte (Binary), else the position. */
function startOf(f: OpenFile, record: number | null): number {
	if (record !== null && record < 1) throw new VbaRuntimeError(63);
	if (f.mode === 'Random') {
		const rec = record ?? Math.floor(f.pos / f.recordLength) + 1;
		f.lastRecord = rec;
		return (rec - 1) * f.recordLength;
	}
	return record === null ? f.pos : record - 1;
}

function fileFor(s: VbaSession, n: number): OpenFile {
	const f = s.files.file(n);
	if (f.mode !== 'Binary' && f.mode !== 'Random') throw new VbaRuntimeError(54);
	return f;
}

/** `Put #n, [record], value`. */
export function filePut(
	s: VbaSession,
	n: number,
	record: number | null,
	v: Value,
	shape: RecordShape,
): void {
	const f = fileFor(s, n);
	const bytes = encodeRecord(v, shape, f.mode === 'Binary');
	f.pos = startOf(f, record);
	if (f.mode === 'Random' && bytes.length > f.recordLength) throw new VbaRuntimeError(59);
	f.writeBytes(bytes);
	if (f.mode === 'Random') f.pos = f.lastRecord * f.recordLength;
}

/** `Get #n, [record], target`: the value read, which the executor stores in the target. */
export function fileGet(
	s: VbaSession,
	n: number,
	record: number | null,
	current: Value,
	shape: RecordShape,
): Value {
	const f = fileFor(s, n);
	if (!f.canRead) throw new VbaRuntimeError(54);
	const r = new Reader(f, startOf(f, record));
	const v = getValue(s, r, current, shape, true, f.mode === 'Binary');
	f.pos = f.mode === 'Random' ? f.lastRecord * f.recordLength : r.at;
	f.lastByte = r.at;
	f.pastEnd = r.short;
	return v;
}
