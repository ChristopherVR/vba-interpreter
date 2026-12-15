// The functions and statements on a file number: FreeFile, EOF, Input(), LOF, Loc, Seek,
// FileAttr and Reset.
import { scalar, toLng } from '../coerce';
import { VbaRuntimeError } from '../errors';
import type { MaybePromise } from '../host';
import type { VbaSession } from '../session';
import { given, vInt, vLng, type Value } from '../value';
import { MODE_NUMBER } from './open-file';
import { fileInputBytes, fileInputChars } from './text';

const numberArg = (s: VbaSession, v: Value): number => toLng(scalar(v), s);

/** `FreeFile([range])`. */
export function freeFile(s: VbaSession, range?: Value): Value {
	const t = s.files;
	t.fs('FreeFile');
	const r = range !== undefined && given(range) ? numberArg(s, range) : 0;
	if (r !== 0 && r !== 1) throw new VbaRuntimeError(5);
	return vInt(t.freeNumber(r));
}

/** `EOF(n)`. */
export function eof(s: VbaSession, n: Value): Value {
	const f = s.files.file(numberArg(s, n));
	return { vt: 11, v: f.eof };
}

/** `Input(count, #n)`: the next `count` characters of an Input or Binary file. */
export function inputChars(s: VbaSession, count: Value, n: Value): Value {
	return fileInputChars(s, numberArg(s, count), numberArg(s, n));
}

/** `InputB(count, #n)` and `InputB$`: read bytes independently of the session code page. */
export function inputBytes(s: VbaSession, count: Value, n: Value): Value {
	return fileInputBytes(s, numberArg(s, count), numberArg(s, n));
}

/** `LOF(n)`: the size in bytes. */
export function lof(s: VbaSession, n: Value): Value {
	return vLng(s.files.file(numberArg(s, n)).size);
}

/**
 * `Loc(n)`: the last record (Random) or byte (Binary); for sequential files the position in
 * 128-byte blocks, rounded up and at least 1 when reading, rounded down when writing (Excel, the
 * file_loc_sequential case).
 */
export function loc(s: VbaSession, n: Value): Value {
	const f = s.files.file(numberArg(s, n));
	if (f.mode === 'Random') return vLng(f.lastRecord);
	if (f.mode === 'Binary') return vLng(f.lastByte);
	if (f.mode === 'Input') return vLng(f.size === 0 ? 0 : Math.max(1, Math.ceil(f.pos / 128)));
	return vLng(Math.floor((f.pos - f.base) / 128));
}

/** `Seek(n)`: the next record (Random) or the next 1-based byte (Append counts from the open). */
export function seek(s: VbaSession, n: Value): Value {
	const f = s.files.file(numberArg(s, n));
	return vLng(f.mode === 'Random' ? Math.floor(f.pos / f.recordLength) + 1 : f.pos - f.base + 1);
}

/** The `Seek #n, position` statement. */
export function fileSeek(s: VbaSession, n: number, position: number): void {
	const f = s.files.file(n);
	if (position < 1) throw new VbaRuntimeError(63);
	f.pos = f.mode === 'Random' ? (position - 1) * f.recordLength : f.base + position - 1;
}

/** `FileAttr(n, 1)`: the mode number (`returntype` 2, the OS handle, is not available). */
export function fileAttr(s: VbaSession, n: Value, returnType: Value): Value {
	const f = s.files.file(numberArg(s, n));
	if (numberArg(s, returnType) !== 1) throw new VbaRuntimeError(5);
	return vInt(MODE_NUMBER[f.mode]);
}

/** The `Reset` statement: closes every file. */
export function resetFiles(s: VbaSession): MaybePromise<void> {
	return s.files.reset();
}
