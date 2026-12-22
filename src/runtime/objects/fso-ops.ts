// The file system work of Scripting.FileSystemObject: matching, copying, moving and deleting
// files and folder trees through the session's platform. The errors are the ones Excel's FSO
// raises (the file_fso_files case): 53 file not found, 76 path not found, 58 already exists,
// 70 permission denied (a read-only or open file, or a read-only file system). The changes it
// shares with the VBA statements are in files/changes.ts.
import { raise } from '../errors';
import {
	copyFile as copyEntry,
	denying,
	refuseIntoItself,
	removeFile,
	renameEntry,
} from '../files/changes';
import { withoutReadOnly } from '../files/attributes';
import { childPath, hasWildcard, samePath } from '../files/paths';
import { matchEntries } from '../files/wildcards';
import { andThen, type FileWork } from '../files/work';
import type { MaybePromise } from '../host';
import type { VbaFilePath, VbaFileStat } from '../platform';
import type { VbaSession } from '../session';

/** FileSystemObject reports a refused change as 70 (Permission denied). */
export const DENIED = 70;

/** How many files and folders one copy, delete or size may touch. */
const MAX_TREE = 100_000;

/** Counts `n` more entries of one tree walk: 70 past {@link MAX_TREE}. */
function count(budget: { left: number }, n: number): void {
	budget.left -= n;
	if (budget.left < 0) raise(DENIED);
}

/** The entries a name or pattern (`*.txt`) matches in its folder, of one kind. */
export function matches(
	s: VbaSession,
	w: FileWork,
	text: string,
	kind: 'file' | 'directory',
): MaybePromise<VbaFilePath[]> {
	const full = s.files.resolve(text, true);
	const pattern = full.at(-1);
	const folder = full.slice(0, -1);
	if (pattern === undefined) return [];
	if (!hasWildcard(pattern))
		return andThen(w.stat(full), (st) => (st?.kind === kind ? [full] : []));
	return andThen(w.stat(folder), (st) => {
		if (st?.kind !== 'directory') return [];
		return andThen(w.list(folder), (entries) =>
			matchEntries(w, entries, pattern)
				.filter((e) => e.kind === kind)
				.map((e) => childPath(folder, e.name)),
		);
	});
}

/**
 * Where a copy or move of `source` goes: into the folder `dest` when it ends in a separator or the
 * source was a pattern (76 when there is no such folder), else `dest` itself, whatever is there.
 */
export function targetOf(
	s: VbaSession,
	w: FileWork,
	source: VbaFilePath,
	dest: string,
	pattern = false,
): MaybePromise<VbaFilePath> {
	const path = s.files.resolve(dest);
	if (!pattern && !/[\\/]$/.test(dest)) return path;
	return andThen(w.stat(path), (st) => {
		if (st?.kind !== 'directory') raise(76);
		return childPath(path, source.at(-1) as string);
	});
}

/** Copies one file; `overwrite` false makes an existing target error 58. */
export function copyFile(
	s: VbaSession,
	w: FileWork,
	from: VbaFilePath,
	to: VbaFilePath,
	overwrite: boolean,
): MaybePromise<void> {
	w.changing(DENIED);
	if (samePath(from, to)) raise(DENIED);
	return copyEntry(s.files, w, from, to, overwrite, DENIED);
}

/** Moves a file or folder; an existing target is error 58. */
export function move(
	s: VbaSession,
	w: FileWork,
	from: VbaFilePath,
	to: VbaFilePath,
): MaybePromise<void> {
	w.changing(DENIED);
	if (s.files.isOpen(from)) raise(DENIED);
	return renameEntry(w, from, to, DENIED);
}

/** Deletes a file; a read-only one only with `force` (else 70). */
export function deleteFile(
	s: VbaSession,
	w: FileWork,
	path: VbaFilePath,
	force: boolean,
): MaybePromise<void> {
	w.changing(DENIED);
	if (s.files.isOpen(path)) raise(DENIED);
	return removeFile(w, path, force, DENIED);
}

/** Deletes a folder and everything in it; what is read-only only with `force` (else 70). */
export function deleteTree(
	s: VbaSession,
	w: FileWork,
	path: VbaFilePath,
	force: boolean,
): MaybePromise<void> {
	w.changing(DENIED);
	if (path.length === 0 || samePath(path, s.files.cwd.slice(0, path.length))) raise(DENIED);
	return andThen(w.stat(path), (st) => deleteFolder(s, w, path, st, force, { left: MAX_TREE }));
}

function deleteFolder(
	s: VbaSession,
	w: FileWork,
	path: VbaFilePath,
	st: VbaFileStat | null,
	force: boolean,
	budget: { left: number },
): MaybePromise<void> {
	if (st?.readOnly && !force) raise(DENIED);
	// A platform that cannot clear the flag decides itself whether the folder may go.
	const clear =
		st?.readOnly && w.fs.setAttributes
			? denying(DENIED, () =>
					w.setAttributes(path, withoutReadOnly(st, w.fs.keepsSystemFlag), DENIED),
				)
			: undefined;
	return andThen(clear, () =>
		andThen(w.list(path), (entries) => {
			count(budget, entries.length);
			return andThen(
				w.each(entries, (e) => {
					const child = childPath(path, e.name);
					return e.kind === 'directory'
						? deleteFolder(s, w, child, e, force, budget)
						: deleteFile(s, w, child, force);
				}),
				() => denying(DENIED, () => w.removeDirectory(path)),
			);
		}),
	);
}

/** Copies a folder and everything in it, merging into an existing target; never into itself. */
export function copyTree(
	s: VbaSession,
	w: FileWork,
	from: VbaFilePath,
	to: VbaFilePath,
	overwrite: boolean,
): MaybePromise<void> {
	w.changing(DENIED);
	return andThen(w.stat(from), (src) =>
		andThen(refuseIntoItself(w, from, src?.id, to, DENIED), () =>
			copyInto(s, w, from, to, overwrite, { left: MAX_TREE }),
		),
	);
}

function copyInto(
	s: VbaSession,
	w: FileWork,
	from: VbaFilePath,
	to: VbaFilePath,
	overwrite: boolean,
	budget: { left: number },
): MaybePromise<void> {
	return andThen(w.stat(to), (dst) => {
		if (dst?.kind === 'file') raise(58);
		const made = dst ? undefined : denying(DENIED, () => w.makeDirectory(to));
		return andThen(made, () =>
			andThen(w.list(from), (entries) => {
				count(budget, entries.length);
				return w.each(entries, (e) => {
					const source = childPath(from, e.name);
					const target = childPath(to, e.name);
					return e.kind === 'directory'
						? copyInto(s, w, source, target, overwrite, budget)
						: copyFile(s, w, source, target, overwrite);
				});
			}),
		);
	});
}

/** The total size of the files under a folder. */
export function treeSize(
	w: FileWork,
	path: VbaFilePath,
	budget = { left: MAX_TREE },
): MaybePromise<number> {
	return andThen(w.list(path), (entries) => {
		count(budget, entries.length);
		let total = 0;
		return andThen(
			w.each(entries, (e) =>
				e.kind === 'directory'
					? andThen(treeSize(w, childPath(path, e.name), budget), (n) => {
							total += n;
						})
					: void (total += e.size),
			),
			() => total,
		);
	});
}
