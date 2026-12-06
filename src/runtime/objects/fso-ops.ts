// The file system work of Scripting.FileSystemObject: matching, copying, moving and deleting
// files and folder trees through the session's platform. The errors are the ones Excel's FSO
// raises (the file_fso_files case): 53 file not found, 76 path not found, 58 already exists,
// 70 permission denied (a read-only or open file, or a read-only file system).
import { VbaRuntimeError } from '../errors';
import { andThen } from '../files/table';
import { hasWildcard, samePath, wildcardMatcher } from '../files/paths';
import type { MaybePromise } from '../host';
import type { VbaDirEntry, VbaFilePath, VbaFileStat, VbaFileSystem } from '../platform';
import type { VbaSession } from '../session';
import { permissionDenied } from './text-stream';

/** How many files and folders one copy or delete may touch. */
const MAX_TREE = 100_000;

/** Runs `f` over `items` one after another, waiting on each. */
export function each<T>(
	items: readonly T[],
	f: (item: T) => MaybePromise<void>,
): MaybePromise<void> {
	const next = (i: number): MaybePromise<void> =>
		i < items.length ? andThen(f(items[i] as T), () => next(i + 1)) : undefined;
	return next(0);
}

export function fsOf(s: VbaSession, what: string): VbaFileSystem {
	return s.files.fs(what);
}

/** A change to the file system: refused with 70 when it is read-only. */
export function changing(s: VbaSession, what: string): VbaFileSystem {
	const fs = fsOf(s, what);
	if (!fs.writable) throw new VbaRuntimeError(70);
	return fs;
}

export function statOf(
	s: VbaSession,
	what: string,
	path: VbaFilePath,
): MaybePromise<VbaFileStat | null> {
	return fsOf(s, what).stat(path);
}

/** A folder's entries sorted by name without case, as Windows lists them. */
export function listOf(
	s: VbaSession,
	what: string,
	folder: VbaFilePath,
): MaybePromise<VbaDirEntry[]> {
	return andThen(fsOf(s, what).list(folder), (entries) =>
		[...entries].sort((a, b) => {
			const x = a.name.toUpperCase();
			const y = b.name.toUpperCase();
			return x < y ? -1 : x > y ? 1 : 0;
		}),
	);
}

/** The entries a name or pattern (`*.txt`) matches in its folder, of one kind. */
export function matches(
	s: VbaSession,
	what: string,
	text: string,
	kind: 'file' | 'directory',
): MaybePromise<VbaFilePath[]> {
	const full = s.files.resolve(text, true);
	const pattern = full.at(-1);
	const folder = full.slice(0, -1);
	if (pattern === undefined) return [];
	if (!hasWildcard(pattern))
		return andThen(statOf(s, what, full), (st) => (st?.kind === kind ? [full] : []));
	return andThen(statOf(s, what, folder), (st) => {
		if (st?.kind !== 'directory') return [];
		const match = wildcardMatcher(pattern);
		return andThen(listOf(s, what, folder), (entries) =>
			entries.filter((e) => e.kind === kind && match(e.name)).map((e) => [...folder, e.name]),
		);
	});
}

/** Where a copy or move of `source` goes: into `dest` when it names a folder, else `dest` itself. */
export function targetOf(
	s: VbaSession,
	what: string,
	source: VbaFilePath,
	dest: string,
): MaybePromise<VbaFilePath> {
	const into = /[\\/]$/.test(dest);
	const path = s.files.resolve(dest);
	return andThen(statOf(s, what, path), (st) => {
		if (into && st?.kind !== 'directory') throw new VbaRuntimeError(76);
		return into || st?.kind === 'directory' ? [...path, source.at(-1) as string] : path;
	});
}

const isOpen = (s: VbaSession, path: VbaFilePath): boolean => s.files.isOpen(path);

/** Copies one file; `overwrite` false makes an existing target error 58. */
export function copyFile(
	s: VbaSession,
	from: VbaFilePath,
	to: VbaFilePath,
	overwrite: boolean,
): MaybePromise<void> {
	const fs = changing(s, 'CopyFile');
	if (samePath(from, to)) throw new VbaRuntimeError(70);
	return andThen(fs.stat(from), (src) => {
		if (src?.kind !== 'file') throw new VbaRuntimeError(53);
		if (src.size > s.files.limits.maxFileBytes) throw new VbaRuntimeError(7);
		return andThen(fs.stat(to.slice(0, -1)), (parent) => {
			if (to.length > 1 && parent?.kind !== 'directory') throw new VbaRuntimeError(76);
			return andThen(fs.stat(to), (dst) => {
				if (dst && !overwrite) throw new VbaRuntimeError(58);
				if (dst?.kind === 'directory' || dst?.readOnly || isOpen(s, to))
					throw new VbaRuntimeError(70);
				return permissionDenied(() => andThen(fs.read(from), (bytes) => fs.write(to, bytes)));
			});
		});
	});
}

/** Moves a file or folder; an existing target is error 58. */
export function move(s: VbaSession, from: VbaFilePath, to: VbaFilePath): MaybePromise<void> {
	const fs = changing(s, 'MoveFile');
	if (isOpen(s, from)) throw new VbaRuntimeError(70);
	return andThen(fs.stat(to), (dst) => {
		if (dst) throw new VbaRuntimeError(58);
		return andThen(fs.stat(to.slice(0, -1)), (parent) => {
			if (to.length > 1 && parent?.kind !== 'directory') throw new VbaRuntimeError(76);
			return permissionDenied(() => fs.rename(from, to));
		});
	});
}

/** Deletes a file; a read-only one only with `force` (else 70). */
export function deleteFile(s: VbaSession, path: VbaFilePath, force: boolean): MaybePromise<void> {
	const fs = changing(s, 'DeleteFile');
	if (isOpen(s, path)) throw new VbaRuntimeError(70);
	return andThen(fs.stat(path), (st) => {
		if (st?.kind !== 'file') throw new VbaRuntimeError(53);
		if (st.readOnly && !force) throw new VbaRuntimeError(70);
		const clear =
			st.readOnly && fs.setAttributes
				? fs.setAttributes(path, {
						readOnly: false,
						hidden: st.hidden ?? false,
						archive: st.archive ?? true,
					})
				: undefined;
		return andThen(clear, () => permissionDenied(() => fs.remove(path)));
	});
}

/** Deletes a folder and everything in it. */
export function deleteTree(
	s: VbaSession,
	path: VbaFilePath,
	force: boolean,
	budget = { left: MAX_TREE },
): MaybePromise<void> {
	const fs = changing(s, 'DeleteFolder');
	if (path.length === 0 || samePath(path, s.files.cwd.slice(0, path.length)))
		throw new VbaRuntimeError(70);
	return andThen(listOf(s, 'DeleteFolder', path), (entries) => {
		budget.left -= entries.length;
		if (budget.left < 0) throw new VbaRuntimeError(70);
		return andThen(
			each(entries, (e) =>
				e.kind === 'directory'
					? deleteTree(s, [...path, e.name], force, budget)
					: deleteFile(s, [...path, e.name], force),
			),
			() => permissionDenied(() => fs.removeDirectory(path)),
		);
	});
}

/** Copies a folder and everything in it, merging into an existing target. */
export function copyTree(
	s: VbaSession,
	from: VbaFilePath,
	to: VbaFilePath,
	overwrite: boolean,
	budget = { left: MAX_TREE },
): MaybePromise<void> {
	const fs = changing(s, 'CopyFolder');
	if (to.length >= from.length && samePath(to.slice(0, from.length), from))
		throw new VbaRuntimeError(70);
	return andThen(fs.stat(to), (dst) => {
		if (dst?.kind === 'file') throw new VbaRuntimeError(58);
		const made = dst ? undefined : permissionDenied(() => fs.makeDirectory(to));
		return andThen(made, () =>
			andThen(listOf(s, 'CopyFolder', from), (entries) => {
				budget.left -= entries.length;
				if (budget.left < 0) throw new VbaRuntimeError(70);
				return each(entries, (e) =>
					e.kind === 'directory'
						? copyTree(s, [...from, e.name], [...to, e.name], overwrite, budget)
						: copyFile(s, [...from, e.name], [...to, e.name], overwrite),
				);
			}),
		);
	});
}

/** The total size of the files under a folder. */
export function treeSize(
	s: VbaSession,
	path: VbaFilePath,
	budget = { left: MAX_TREE },
): MaybePromise<number> {
	return andThen(listOf(s, 'Size', path), (entries) => {
		budget.left -= entries.length;
		if (budget.left < 0) throw new VbaRuntimeError(70);
		let total = 0;
		return andThen(
			each(entries, (e) =>
				e.kind === 'directory'
					? andThen(treeSize(s, [...path, e.name], budget), (n) => {
							total += n;
						})
					: void (total += e.size),
			),
			() => total,
		);
	});
}
