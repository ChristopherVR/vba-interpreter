// The file statements as the executors call them, with their operands evaluated: Open, Close,
// Lock, Unlock and Width. The text and record statements are in text.ts and binary.ts.
import { letAs, scalar, toLng, toStr } from '../coerce';
import { VbaRuntimeError } from '../errors';
import type { MaybePromise } from '../host';
import type { VbaSession } from '../session';
import { given, type Value } from '../value';
import type { FileMode } from './table';

/** `Open path For mode [Access access] [lock] As #number [Len = recordLength]`. */
export function fileOpen(
	s: VbaSession,
	path: Value,
	mode: FileMode | null,
	access: 'Read' | 'Write' | 'ReadWrite' | null,
	number: Value,
	recordLength?: Value,
): MaybePromise<void> {
	const m = mode ?? 'Random';
	const len =
		recordLength !== undefined && given(recordLength) ? toLng(scalar(recordLength), s) : null;
	if (len !== null && (len < 1 || len > 32767)) throw new VbaRuntimeError(5);
	if (m === 'Input' && access !== null && access !== 'Read') throw new VbaRuntimeError(54);
	if ((m === 'Output' || m === 'Append') && access === 'Read') throw new VbaRuntimeError(54);
	return s.files.open({
		path: toStr(scalar(path), s),
		mode: m,
		access,
		// The number is an Integer: 32768 overflows (error 6) before it is checked (Excel).
		number: toLng(letAs(2, scalar(number), s), s),
		recordLength: len,
	});
}

/** `Close [#n, ...]` (every file when the list is empty). */
export function fileClose(s: VbaSession, numbers: readonly Value[]): MaybePromise<void> {
	if (numbers.length === 0) return s.files.close(null);
	return s.files.close(numbers.map((n) => toLng(scalar(n), s)));
}

/**
 * `Lock #n, [from] [To to]` and `Unlock`: one program owns its files, so nothing is locked, but the
 * number and the range are checked. Records and bytes count from 1: error 63 for a position below
 * it or an end before the start. A sequential file is locked whole, whatever its range.
 */
export function fileLock(s: VbaSession, number: Value, from?: Value, to?: Value): void {
	const n = toLng(scalar(number), s);
	const start = from === undefined ? 1 : toLng(scalar(from), s);
	const end = to === undefined ? start : toLng(scalar(to), s);
	const f = s.files.file(n);
	if (f.mode !== 'Binary' && f.mode !== 'Random') return;
	if (start < 1 || end < start) throw new VbaRuntimeError(63);
}

/** `Width #n, width`: output lines wrap at `width` characters (0 is unlimited). */
export function fileWidth(s: VbaSession, number: Value, width: Value): void {
	const f = s.files.file(toLng(scalar(number), s));
	const w = toLng(scalar(width), s);
	if (w < 0 || w > 255) throw new VbaRuntimeError(5);
	f.width = w;
}
