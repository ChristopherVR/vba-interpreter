// What every member of the Scripting.FileSystemObject objects shares: argument conversion, the
// platform view one member uses, an item's stat, and opening or creating a TextStream.
import { toLng, toStr } from '../coerce';
import { VbaRuntimeError, raise } from '../errors';
import { fileDate } from '../files/ops';
import { displayPath } from '../files/paths';
import { andThen, type FileWork } from '../files/work';
import type { MaybePromise } from '../host';
import type { VbaFilePath } from '../platform';
import type { VbaSession } from '../session';
import { EMPTY, given, vDbl, vLng, vObj, type Value } from '../value';
import { DENIED } from './fso-ops';
import { openTextStream, type IoMode } from './text-stream';

/** A File or Folder object: where it is, which a Move or a new Name changes. */
export interface Item {
	readonly session: VbaSession;
	path: VbaFilePath;
}

export const text = (s: VbaSession, v: Value | undefined): string =>
	v === undefined || !given(v) ? '' : toStr(v, s);
export const flag = (s: VbaSession, v: Value | undefined, otherwise: boolean): boolean =>
	v === undefined || !given(v) ? otherwise : toLng(v, s) !== 0;
export const num = (s: VbaSession, v: Value | undefined, otherwise: number): number =>
	v === undefined || !given(v) ? otherwise : toLng(v, s);
export const done = (): Value => EMPTY;
export const pathText = (it: Item): string => displayPath(it.path, it.session.files.drive);
export const dateOf = fileDate;
/** A size in bytes: a Long, or a Double when it is past what a Long holds. */
export const sizeOf = (bytes: number): Value => (bytes > 0x7fffffff ? vDbl(bytes) : vLng(bytes));

/** The platform as one member of a Scripting object uses it. */
export const work = (s: VbaSession, what = 'FileSystemObject'): FileWork => s.files.work(what);

/** The item's stat, or `missing` when it is not there (or is the other kind). */
export function stat(it: Item, kind: 'file' | 'directory', missing: number) {
	return andThen(work(it.session).stat(it.path), (st) => (st?.kind === kind ? st : raise(missing)));
}

export function textStream(
	s: VbaSession,
	path: VbaFilePath,
	mode: number,
	create: boolean,
	format: number,
): MaybePromise<Value> {
	if (mode !== 1 && mode !== 2 && mode !== 8) throw new VbaRuntimeError(5);
	return andThen(openTextStream(s, path, mode as IoMode, create, format), vObj);
}

/** `CreateTextFile(path, overwrite = True, unicode = False)`. */
export function createTextFile(
	s: VbaSession,
	path: VbaFilePath,
	overwrite: boolean,
	unicode: boolean,
): MaybePromise<Value> {
	const w = s.files.change('CreateTextFile', DENIED);
	return andThen(w.stat(path), (st) => {
		if (st && !overwrite) throw new VbaRuntimeError(58);
		return textStream(s, path, 2, true, unicode ? -1 : 0);
	});
}
