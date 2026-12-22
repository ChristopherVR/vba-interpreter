// Get and Put: variables as bytes, the layout VBA documents for Binary and Random files. Numbers
// are little-endian; a Variant starts with its 2-byte VarType; a variable-length string has a 2-byte
// length except at the top level of a Binary file; a dynamic array in Random or a UDT has a
// 2-byte rank, then a 4-byte count and a 4-byte lower bound per dimension, and so has an array in
// a Variant, whose VarType is 8192 plus its elements'.
import type { VbaArray } from '../array';
import { DEFAULT_ENV, type VbaEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import { checkStringLength } from '../limits';
import type { WindowsCodePage } from '../locale';
import type { VbaSession } from '../session';
import { SCALAR_BYTES, scalarInto } from '../scalar-bytes';
import type { Udt } from '../udt';
import type { Ref } from '../ref';
import { VT, type Value } from '../value';
import { encodeAnsi, type OpenFile } from './open-file';
import { Reader, getValue } from './record-read';
import {
	MAX_NESTING,
	elementShape,
	fieldShape,
	hasArrayDescriptor,
	type RecordShape,
} from './record-shape';

export type { RecordShape } from './record-shape';

class Writer {
	constructor(
		readonly ansiCodePage: WindowsCodePage,
		readonly env: VbaEnv,
	) {}
	private chunks: Uint8Array[] = [];
	length = 0;
	/** Arrays in Variants open around the value being written. */
	nesting = 0;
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
	w.num(SCALAR_BYTES[v.vt] ?? 0, (d) => scalarInto(d, 0, v));
}

function putString(w: Writer, s: string, prefixed: boolean, fixedLength?: number): void {
	if (prefixed && s.length > 0xffff) throw new VbaRuntimeError(59);
	const bytes = encodeAnsi(s, w.ansiCodePage, w.env);
	if (fixedLength !== undefined && bytes.length > fixedLength) {
		// Only trailing space padding may be shortened to fit the field.
		for (let i = fixedLength; i < bytes.length; i++)
			if (bytes[i] !== 32) throw new VbaRuntimeError(59);
		w.push(bytes.subarray(0, fixedLength));
		return;
	}
	if (prefixed) {
		if (bytes.length > 0xffff) throw new VbaRuntimeError(59);
		w.num(2, (d) => d.setUint16(0, bytes.length, true));
	}
	w.push(bytes);
}

function putBounds(w: Writer, a: VbaArray): void {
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

function putArray(w: Writer, a: VbaArray, descriptor: boolean, binary: boolean): void {
	if (descriptor) putBounds(w, a);
	const element = elementShape(a);
	for (const v of a.values()) putValue(w, v, element, false, binary);
}

function putValue(w: Writer, v: Value, shape: RecordShape, top: boolean, binary: boolean): void {
	if (shape.variant) {
		if (v.vt === 9 || v.vt === 36) throw new VbaRuntimeError(13);
		if (v.vt === 8192) return putHeldArray(w, v.v, binary);
		w.num(2, (d) => d.setInt16(0, v.vt, true));
		if (v.vt === 0 || v.vt === 1) return;
		if (v.vt === 8) return putString(w, v.v, true);
		return putScalar(w, v);
	}
	switch (v.vt) {
		case 8:
			if (shape.fixedLength !== undefined) {
				checkStringLength(shape.fixedLength, w.env.limits);
				return putString(
					w,
					v.v.padEnd(shape.fixedLength).slice(0, shape.fixedLength),
					false,
					shape.fixedLength,
				);
			}
			return putString(w, v.v, !(top && binary));
		case 36:
			return putUdt(w, v.v, binary);
		case 8192:
			return putArray(w, v.v, hasArrayDescriptor(v.v, top, binary), binary);
		case 9:
			throw new VbaRuntimeError(13);
		default:
			return putScalar(w, v);
	}
}

/** An array in a Variant: 8192 plus the element's VarType, the bounds, then the elements. */
function putHeldArray(w: Writer, a: VbaArray, binary: boolean): void {
	if (a.elemVt === 9 || a.elemVt === 36) throw new VbaRuntimeError(13);
	if (++w.nesting > MAX_NESTING) throw new VbaRuntimeError(28);
	w.num(2, (d) => d.setUint16(0, 8192 + a.elemVt, true));
	putArray(w, a, true, binary);
	w.nesting--;
}

function putUdt(w: Writer, u: Udt, binary: boolean): void {
	u.type.fields.forEach((f, i) => putValue(w, u.values[i] as Value, fieldShape(f), false, binary));
}

/** The bytes `Put` writes for `v`. */
export function encodeRecord(
	v: Value,
	shape: RecordShape,
	binary: boolean,
	page: WindowsCodePage = 1252,
	env: VbaEnv = DEFAULT_ENV,
): Uint8Array {
	const w = new Writer(page, env);
	putValue(w, v, shape, true, binary);
	return w.bytes();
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
	const bytes = encodeRecord(v, shape, f.mode === 'Binary', f.ansiCodePage, s);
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
	const r = new Reader(f, startOf(f, record), s);
	const v = getValue(s, r, current, shape, true, f.mode === 'Binary');
	f.pos = f.mode === 'Random' ? f.lastRecord * f.recordLength : r.at;
	f.lastByte = r.at;
	f.pastEnd = r.short;
	return v;
}

/** Read a record into a variable. Declared arrays are already filled in place by fileGet.
 * Storing them again would copy a dynamic array and illegally reassign a fixed one.
 */
export function fileGetInto(
	s: VbaSession,
	n: number,
	record: number | null,
	target: Ref,
	shape: RecordShape,
): void {
	const value = fileGet(s, n, record, target.get(), shape);
	if (shape.variant || value.vt !== VT.Array) target.set(value);
}
