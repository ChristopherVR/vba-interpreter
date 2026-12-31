// The changes VBA's file statements and the Scripting objects share: copying, renaming and deleting
// a file, making a folder. The checks and their order are the same; only the error for a refused
// change differs, which the caller passes as `denied`: 75 (Path/File access error) for the
// statements, 70 (Permission denied) for FileSystemObject.
import { VbaRuntimeError, raise } from '../errors';
import type { MaybePromise } from '../host';
import type { VbaFilePath, VbaFileStat } from '../platform';
import { withoutReadOnly } from './attributes';
import { samePath } from './paths';
import type { FileTable } from './table';
import { andThen, type FileWork } from './work';

/** Runs a platform change, reporting its access error (75) as `denied`. */
export function denying<T>(denied: number, work: () => MaybePromise<T>): MaybePromise<T> {
	const map = (e: unknown): never => {
		throw e instanceof VbaRuntimeError && e.number === 75 && denied !== 75
			? new VbaRuntimeError(denied)
			: e;
	};
	try {
		const r = work();
		return r instanceof Promise ? r.catch(map) : r;
	} catch (e) {
		return map(e);
	}
}

/**
 * Copies a file: 53 without the source (76 for the statement without the source's folder), 7 past the file size limit, 76 without the target's
 * folder, 58 when the target exists and `overwrite` is false, `denied` for a target that is a
 * folder, read-only or open.
 */
export function copyFile(
	t: FileTable,
	w: FileWork,
	from: VbaFilePath,
	to: VbaFilePath,
	overwrite: boolean,
	denied: number,
): MaybePromise<void> {
	return andThen(w.stat(from), (found) => {
		const lacks = !found && denied === 75 ? w.lacking(from) : undefined;
		return andThen(lacks, () => andThen(w.needFile(from), copy));
	});
	function copy(src: VbaFileStat): MaybePromise<void> {
		if (src.size > t.limits.maxFileBytes) raise(7);
		return andThen(w.needFolder(to.slice(0, -1)), () =>
			andThen(w.stat(to), (dst) => {
				if (dst && !overwrite) raise(58);
				if (dst?.kind === 'directory' || dst?.readOnly || t.isOpen(to)) raise(denied);
				return denying(denied, () => andThen(w.read(from), (bytes) => w.write(to, bytes)));
			}),
		);
	}
}

/**
 * `denied` when `to` is the folder `from` or inside it: by name, and by the platform's identity
 * of each existing folder on the way (`VbaFileStat.id`), so another name for the same folder (an
 * 8.3 short name) does not get past.
 */
export function refuseIntoItself(
	w: FileWork,
	from: VbaFilePath,
	id: string | undefined,
	to: VbaFilePath,
	denied: number,
): MaybePromise<void> {
	if (to.length >= from.length && samePath(to.slice(0, from.length), from)) raise(denied);
	if (id === undefined) return undefined;
	const step = (n: number): MaybePromise<void> =>
		n > to.length
			? undefined
			: andThen(w.stat(to.slice(0, n)), (st) => {
					if (!st) return undefined;
					if (st.id === id) raise(denied);
					return step(n + 1);
				});
	return step(1);
}

/**
 * Renames or moves a file or folder: 53 without the source, `denied` for a folder moved into
 * itself, 76 without the target's folder (53 for the statement), 58 when the target exists.
 */
export function renameEntry(
	w: FileWork,
	from: VbaFilePath,
	to: VbaFilePath,
	denied: number,
): MaybePromise<void> {
	return andThen(w.stat(from), (src) => {
		if (!src) raise(53);
		const inside =
			src?.kind === 'directory' ? refuseIntoItself(w, from, src.id, to, denied) : undefined;
		return andThen(inside, () =>
			andThen(w.needFolder(to.slice(0, -1), denied === 75 ? 53 : 76), () =>
				andThen(w.stat(to), (dst) => {
					if (dst) raise(58);
					return denying(denied, () => w.rename(from, to));
				}),
			),
		);
	});
}

/** Deletes a file: 53 when it is not one, `denied` when read-only unless `force` clears the flag. */
export function removeFile(
	w: FileWork,
	path: VbaFilePath,
	force: boolean,
	denied: number,
): MaybePromise<void> {
	return andThen(w.needFile(path), (st) => {
		if (st.readOnly && !force) raise(denied);
		const clear = st.readOnly
			? w.setAttributes(path, withoutReadOnly(st, w.fs.keepsSystemFlag), denied)
			: undefined;
		return andThen(clear, () => denying(denied, () => w.remove(path)));
	});
}

/** Makes a folder: `exists` (75 for MkDir, 58 for CreateFolder) when something is there, 76 without its parent. */
export function makeFolder(
	w: FileWork,
	path: VbaFilePath,
	exists: number,
	denied: number,
): MaybePromise<void> {
	if (path.length === 0) raise(exists);
	return andThen(w.needFolder(path.slice(0, -1)), () =>
		andThen(w.stat(path), (st) => {
			if (st) raise(exists);
			return denying(denied, () => w.makeDirectory(path));
		}),
	);
}
