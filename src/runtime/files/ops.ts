// VBA.FileSystem ([MS-VBAL] 6.1.2.5): Dir, Kill, Name, FileCopy, MkDir and the other functions
// and statements on paths and file numbers, over the session's platform file system.
import { scalar, toLng, toStr } from '../coerce';
import { VbaRuntimeError } from '../errors';
import type { MaybePromise } from '../host';
import type { VbaDirEntry, VbaFilePath, VbaFileStat } from '../platform';
import type { VbaSession } from '../session';
import { EMPTY_STR, given, vDate, vInt, vLng, vStr, type Value } from '../value';
import { fileInputChars } from './text';
import { displayPath, hasWildcard, samePath, wildcardMatcher } from './paths';
import { MODE_NUMBER, andThen, type FileTable } from './table';

const pathArg = (s: VbaSession, v: Value): string => toStr(scalar(v), s);
const numberArg = (s: VbaSession, v: Value): number => toLng(scalar(v), s);

/** Error 75 (Path/File access error) when the file system is read-only. */
function writable(t: FileTable, what: string): void {
	if (!t.fs(what).writable) throw new VbaRuntimeError(75);
}

function statOf(t: FileTable, what: string, path: VbaFilePath): MaybePromise<VbaFileStat | null> {
	return t.fs(what).stat(path);
}

/** The file at `path`, else error 53 (File not found); a folder is not a file. */
function needFile(t: FileTable, what: string, path: VbaFilePath): MaybePromise<VbaFileStat> {
	return andThen(statOf(t, what, path), (st) => {
		if (!st || st.kind !== 'file') throw new VbaRuntimeError(53);
		return st;
	});
}

/** The folder at `path`, else error 76 (Path not found). */
function needFolder(t: FileTable, what: string, path: VbaFilePath): MaybePromise<void> {
	if (path.length === 0) return undefined;
	return andThen(statOf(t, what, path), (st) => {
		if (st?.kind !== 'directory') throw new VbaRuntimeError(76);
	});
}

/** `CurDir([drive])`. */
export function curDir(s: VbaSession, drive?: Value): Value {
	const t = s.files;
	t.fs('CurDir');
	if (drive !== undefined && given(drive)) {
		const d = pathArg(s, drive);
		if (d !== '' && d[0]?.toUpperCase() !== t.drive.toUpperCase()) throw new VbaRuntimeError(68);
	}
	return vStr(displayPath(t.cwd, t.drive));
}

/** `ChDir path`. */
export function chDir(s: VbaSession, path: Value): MaybePromise<void> {
	const t = s.files;
	const target = t.resolve(pathArg(s, path));
	return andThen(needFolder(t, 'ChDir', target), () => {
		t.cwd = target;
	});
}

/** `ChDrive drive`: only the program's one drive exists. */
export function chDrive(s: VbaSession, drive: Value): void {
	const t = s.files;
	t.fs('ChDrive');
	const d = pathArg(s, drive);
	if (d !== '' && d[0]?.toUpperCase() !== t.drive.toUpperCase()) throw new VbaRuntimeError(68);
}

const VB_HIDDEN = 2;
const VB_DIRECTORY = 16;

/** `Dir(pathname, attributes)`, and `Dir()` for the next match. */
export function dir(s: VbaSession, pathname?: Value, attributes?: Value): MaybePromise<Value> {
	const t = s.files;
	t.fs('Dir');
	if (pathname === undefined || !given(pathname)) {
		if (t.dirRest === null) throw new VbaRuntimeError(5);
		const next = t.dirRest.shift();
		if (next === undefined) t.dirRest = null;
		return next === undefined ? EMPTY_STR : vStr(next);
	}
	const attrs = attributes !== undefined && given(attributes) ? numberArg(s, attributes) : 0;
	const text = pathArg(s, pathname);
	const folderOnly = text === '' || /[\\/:]$/.test(text);
	const full = folderOnly ? t.cwd : t.resolve(text, true);
	const folder = folderOnly ? (text === '' ? t.cwd : t.resolve(text)) : full.slice(0, -1);
	const pattern = folderOnly ? '*' : (full.at(-1) as string);
	const wanted = (e: VbaDirEntry): boolean =>
		(e.kind === 'file' || (attrs & VB_DIRECTORY) !== 0) && (!e.hidden || (attrs & VB_HIDDEN) !== 0);
	return andThen(statOf(t, 'Dir', folder), (st) => {
		if (folder.length > 0 && st?.kind !== 'directory') {
			t.dirRest = null;
			return EMPTY_STR;
		}
		return andThen(t.fs('Dir').list(folder), (entries) => {
			const match = wildcardMatcher(pattern);
			const names = [...entries]
				.filter((e) => match(e.name) && wanted(e))
				.map((e) => e.name)
				.sort((a, b) =>
					a.toUpperCase() < b.toUpperCase() ? -1 : a.toUpperCase() > b.toUpperCase() ? 1 : 0,
				);
			if ((attrs & VB_DIRECTORY) !== 0 && folder.length > 0 && hasWildcard(pattern) && match('.'))
				names.unshift('.', '..');
			const first = names.shift();
			t.dirRest = first === undefined ? null : names;
			return first === undefined ? EMPTY_STR : vStr(first);
		});
	});
}

/** `FileLen(pathname)`: bytes, as a Long. */
export function fileLen(s: VbaSession, pathname: Value): MaybePromise<Value> {
	const t = s.files;
	return andThen(needFile(t, 'FileLen', t.resolve(pathArg(s, pathname))), (st) => vLng(st.size));
}

/** `FileDateTime(pathname)`: the last change, in the session's time zone. */
export function fileDateTime(s: VbaSession, pathname: Value): MaybePromise<Value> {
	const t = s.files;
	const path = t.resolve(pathArg(s, pathname));
	return andThen(statOf(t, 'FileDateTime', path), (st) => {
		if (!st) throw new VbaRuntimeError(53);
		const ms = st.modified.getTime() + s.utcOffset(st.modified) * 60000;
		return vDate(Math.round(ms / 1000) / 86400 + 25569);
	});
}

/** `GetAttr(pathname)`: 1 read-only, 2 hidden, 16 folder, 32 archive. */
export function getAttr(s: VbaSession, pathname: Value): MaybePromise<Value> {
	const t = s.files;
	const path = t.resolve(pathArg(s, pathname));
	return andThen(statOf(t, 'GetAttr', path), (st) => {
		if (!st) throw new VbaRuntimeError(path.length === 0 ? 76 : 53);
		const archive = st.kind === 'file' && st.archive !== false;
		const a =
			(st.readOnly ? 1 : 0) |
			(st.hidden ? 2 : 0) |
			(st.kind === 'directory' ? 16 : 0) |
			(archive ? 32 : 0);
		return vInt(a);
	});
}

/** `SetAttr pathname, attributes`: read-only, hidden and archive, set as given. */
export function setAttr(s: VbaSession, pathname: Value, attributes: Value): MaybePromise<void> {
	const t = s.files;
	writable(t, 'SetAttr');
	const path = t.resolve(pathArg(s, pathname));
	const a = numberArg(s, attributes);
	if (t.isOpen(path)) throw new VbaRuntimeError(75);
	const fs = t.fs('SetAttr');
	return andThen(needFile(t, 'SetAttr', path), () => {
		if (!fs.setAttributes) throw new VbaRuntimeError(75);
		return fs.setAttributes(path, {
			readOnly: (a & 1) !== 0,
			hidden: (a & 2) !== 0,
			archive: (a & 32) !== 0,
		});
	});
}

/** `Kill pathname`: deletes the files a name or pattern matches (error 53 when none). */
export function kill(s: VbaSession, pathname: Value): MaybePromise<void> {
	const t = s.files;
	writable(t, 'Kill');
	const fs = t.fs('Kill');
	const full = t.resolve(pathArg(s, pathname), true);
	const folder = full.slice(0, -1);
	const pattern = full.at(-1);
	if (pattern === undefined) throw new VbaRuntimeError(53);
	return andThen(needFolder(t, 'Kill', folder), () =>
		andThen(fs.list(folder), (entries) => {
			const match = wildcardMatcher(pattern);
			const victims = entries.filter((e) => e.kind === 'file' && !e.hidden && match(e.name));
			if (victims.length === 0) throw new VbaRuntimeError(53);
			const paths = victims.map((e) => [...folder, e.name]);
			if (paths.some((p) => t.isOpen(p))) throw new VbaRuntimeError(55);
			if (victims.some((e) => e.readOnly)) throw new VbaRuntimeError(75);
			const next = (i: number): MaybePromise<void> =>
				i < paths.length
					? andThen(fs.remove(paths[i] as VbaFilePath), () => next(i + 1))
					: undefined;
			return next(0);
		}),
	);
}

/** `MkDir path` (error 75 when it exists). */
export function mkDir(s: VbaSession, path: Value): MaybePromise<void> {
	const t = s.files;
	writable(t, 'MkDir');
	const target = t.resolve(pathArg(s, path));
	if (target.length === 0) throw new VbaRuntimeError(75);
	return andThen(needFolder(t, 'MkDir', target.slice(0, -1)), () =>
		andThen(statOf(t, 'MkDir', target), (st) => {
			if (st) throw new VbaRuntimeError(75);
			return t.fs('MkDir').makeDirectory(target);
		}),
	);
}

/** `RmDir path`: an empty folder (75 when it holds anything, 76 when it is missing). */
export function rmDir(s: VbaSession, path: Value): MaybePromise<void> {
	const t = s.files;
	writable(t, 'RmDir');
	const target = t.resolve(pathArg(s, path));
	if (target.length === 0 || samePath(target, t.cwd)) throw new VbaRuntimeError(75);
	return andThen(needFolder(t, 'RmDir', target), () =>
		andThen(t.fs('RmDir').list(target), (entries) => {
			if (entries.length > 0) throw new VbaRuntimeError(75);
			return t.fs('RmDir').removeDirectory(target);
		}),
	);
}

/** `Name oldpath As newpath`: renames or moves a file or folder. */
export function nameFile(s: VbaSession, oldPath: Value, newPath: Value): MaybePromise<void> {
	const t = s.files;
	writable(t, 'Name');
	const from = t.resolve(pathArg(s, oldPath));
	const to = t.resolve(pathArg(s, newPath));
	if (from.length === 0 || to.length === 0) throw new VbaRuntimeError(75);
	if (t.isOpen(from)) throw new VbaRuntimeError(55);
	return andThen(statOf(t, 'Name', from), (src) => {
		if (!src) throw new VbaRuntimeError(53);
		return andThen(needFolder(t, 'Name', to.slice(0, -1)), () =>
			andThen(statOf(t, 'Name', to), (dst) => {
				if (dst) throw new VbaRuntimeError(58);
				return t.fs('Name').rename(from, to);
			}),
		);
	});
}

/** `FileCopy source, destination`: error 55 when the destination is open, or the source is open for anything but Input. */
export function fileCopy(s: VbaSession, source: Value, destination: Value): MaybePromise<void> {
	const t = s.files;
	writable(t, 'FileCopy');
	const fs = t.fs('FileCopy');
	const from = t.resolve(pathArg(s, source));
	const to = t.resolve(pathArg(s, destination));
	if (t.opened(from).some((f) => f.mode !== 'Input') || t.isOpen(to)) throw new VbaRuntimeError(55);
	return andThen(needFile(t, 'FileCopy', from), (st) => {
		if (st.size > t.limits.maxFileBytes) throw new VbaRuntimeError(7);
		return andThen(needFolder(t, 'FileCopy', to.slice(0, -1)), () =>
			andThen(statOf(t, 'FileCopy', to), (dst) => {
				if (dst?.kind === 'directory' || dst?.readOnly) throw new VbaRuntimeError(75);
				return andThen(fs.read(from), (bytes) => fs.write(to, bytes));
			}),
		);
	});
}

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
