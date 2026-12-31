// VBA.FileSystem ([MS-VBAL] 6.1.2.5): Dir, Kill, Name, FileCopy, MkDir and the other functions
// and statements on paths, over the session's platform file system. The changes they share with
// FileSystemObject are in changes.ts; the functions on file numbers are in numbered.ts.
import { scalar, toLng, toStr } from '../coerce';
import { VbaRuntimeError, raise } from '../errors';
import type { MaybePromise } from '../host';
import type { VbaSession } from '../session';
import { EMPTY_STR, given, vDate, vInt, vLng, vStr, type Value } from '../value';
import { attributeFlags, attributeNumber, isListed, isSettable } from './attributes';
import { copyFile, makeFolder, renameEntry } from './changes';
import { displayPath, hasWildcard, samePath } from './paths';
import { matchEntries, wildcardMatcher } from './wildcards';
import { andThen } from './work';

export * from './numbered';

/** Statements report a refused change as 75 (Path/File access error). */
const DENIED = 75;

const pathArg = (s: VbaSession, v: Value): string => toStr(scalar(v), s);
const numberArg = (s: VbaSession, v: Value): number => toLng(scalar(v), s);

/** A date as VBA shows a file's time: the instant in the session's time zone, to the second. */
export function fileDate(s: VbaSession, d: Date): Value {
	const ms = d.getTime() + s.utcOffset(d) * 60000;
	return vDate(Math.round(ms / 1000) / 86400 + 25569);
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
	const w = t.work('ChDir');
	const target = t.resolve(pathArg(s, path));
	return andThen(w.needFolder(target), () => {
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

const VB_DIRECTORY = 16;

/** `Dir(pathname, attributes)`, and `Dir()` for the next match. */
export function dir(s: VbaSession, pathname?: Value, attributes?: Value): MaybePromise<Value> {
	const t = s.files;
	const w = t.work('Dir');
	if (pathname === undefined || !given(pathname)) {
		if (t.dirRest === null) throw new VbaRuntimeError(5);
		const next = t.dirRest.shift();
		if (next === undefined) t.dirRest = null;
		return next === undefined ? EMPTY_STR : vStr(next);
	}
	const attrs = attributes !== undefined && given(attributes) ? numberArg(s, attributes) : 0;
	const text = pathArg(s, pathname);
	const folderOnly = text === '' || /[\\/:]$/.test(text);
	// A `..` at the root stays there, as on Windows.
	const full = text === '' ? t.cwd : t.resolve(text, !folderOnly, t.cwd, true);
	const folder = folderOnly ? full : full.slice(0, -1);
	const pattern = folderOnly ? '*' : full.at(-1);
	if (pattern === undefined) {
		// `.` or `x\..` at the root names the root itself, which no folder lists.
		const found = (attrs & VB_DIRECTORY) !== 0;
		t.dirRest = found ? [] : null;
		return found ? vStr('.') : EMPTY_STR;
	}
	return andThen(w.stat(folder), (st) => {
		if (folder.length > 0 && st?.kind !== 'directory') {
			t.dirRest = null;
			return EMPTY_STR;
		}
		return andThen(w.list(folder), (entries) => {
			const names = matchEntries(w, entries, pattern)
				.filter((e) => isListed(e, attrs))
				.map((e) => e.name);
			if (
				(attrs & VB_DIRECTORY) !== 0 &&
				folder.length > 0 &&
				hasWildcard(pattern) &&
				wildcardMatcher(pattern)('.')
			)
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
	const w = t.work('FileLen');
	const path = t.resolve(pathArg(s, pathname));
	return andThen(w.stat(path), (st) =>
		st?.kind === 'file' ? vLng(st.size) : st ? raise(53) : w.lacking(path),
	);
}

/** `FileDateTime(pathname)`: the last change, in the session's time zone. */
export function fileDateTime(s: VbaSession, pathname: Value): MaybePromise<Value> {
	const t = s.files;
	const w = t.work('FileDateTime');
	const path = t.resolve(pathArg(s, pathname));
	return andThen(w.stat(path), (st) => (st ? fileDate(s, st.modified) : w.lacking(path)));
}

/** `GetAttr(pathname)`: 1 read-only, 2 hidden, 4 system, 16 folder, 32 archive. */
export function getAttr(s: VbaSession, pathname: Value): MaybePromise<Value> {
	const t = s.files;
	const w = t.work('GetAttr');
	const path = t.resolve(pathArg(s, pathname));
	return andThen(w.stat(path), (st) => {
		if (st) return vInt(attributeNumber(st));
		return path.length === 0 ? raise(76) : w.lacking(path);
	});
}

/**
 * `SetAttr pathname, attributes`: read-only, hidden, system and archive, set as given. Error 5 for
 * any other attribute, 55 for an open file.
 */
export function setAttr(s: VbaSession, pathname: Value, attributes: Value): MaybePromise<void> {
	const t = s.files;
	const w = t.change('SetAttr', DENIED);
	const path = t.resolve(pathArg(s, pathname));
	const a = numberArg(s, attributes);
	if (!isSettable(a)) throw new VbaRuntimeError(5);
	if (t.isOpen(path)) throw new VbaRuntimeError(55);
	return andThen(w.needFile(path), () => w.setAttributes(path, attributeFlags(a), DENIED));
}

/** `Kill pathname`: deletes the files a name or pattern matches (error 53 when none). */
export function kill(s: VbaSession, pathname: Value): MaybePromise<void> {
	const t = s.files;
	const w = t.change('Kill', DENIED);
	const full = t.resolve(pathArg(s, pathname), true);
	const folder = full.slice(0, -1);
	const pattern = full.at(-1);
	if (pattern === undefined) throw new VbaRuntimeError(53);
	return andThen(w.stat(folder), (st) =>
		// (A folder that is not there holds no such file: 53, not 76.)
		andThen(folder.length === 0 || st?.kind === 'directory' ? w.list(folder) : [], (entries) => {
			const victims = matchEntries(w, entries, pattern).filter((e) => isListed(e, 0));
			if (victims.length === 0) throw new VbaRuntimeError(53);
			const paths = victims.map((e) => [...folder, e.name]);
			if (paths.some((p) => t.isOpen(p))) throw new VbaRuntimeError(55);
			if (victims.some((e) => e.readOnly)) throw new VbaRuntimeError(75);
			return w.each(paths, (p) => w.remove(p));
		}),
	);
}

/** `MkDir path` (error 75 when it exists). */
export function mkDir(s: VbaSession, path: Value): MaybePromise<void> {
	const t = s.files;
	const w = t.change('MkDir', DENIED);
	return makeFolder(w, t.resolve(pathArg(s, path)), 75, DENIED);
}

/** `RmDir path`: an empty folder (75 when it holds anything, 76 when it is missing). */
export function rmDir(s: VbaSession, path: Value): MaybePromise<void> {
	const t = s.files;
	const w = t.change('RmDir', DENIED);
	const target = t.resolve(pathArg(s, path));
	if (target.length === 0 || samePath(target, t.cwd)) throw new VbaRuntimeError(75);
	return andThen(w.needFolder(target), () =>
		andThen(w.fs.list(target), (entries) => {
			if (entries.length > 0) throw new VbaRuntimeError(75);
			return w.removeDirectory(target);
		}),
	);
}

/** `Name oldpath As newpath`: renames or moves a file or folder (74 to another drive). */
export function nameFile(s: VbaSession, oldPath: Value, newPath: Value): MaybePromise<void> {
	const t = s.files;
	const w = t.change('Name', DENIED);
	const from = t.resolve(pathArg(s, oldPath));
	const target = pathArg(s, newPath);
	const drive = /^([A-Za-z]):/.exec(target)?.[1];
	if (drive && drive.toUpperCase() !== t.drive.toUpperCase()) throw new VbaRuntimeError(74);
	const to = t.resolve(target);
	if (from.length === 0 || to.length === 0) throw new VbaRuntimeError(75);
	if (t.isOpen(from)) throw new VbaRuntimeError(55);
	return renameEntry(w, from, to, DENIED);
}

/** `FileCopy source, destination`: error 55 when the destination is open, or the source is open for anything but Input. */
export function fileCopy(s: VbaSession, source: Value, destination: Value): MaybePromise<void> {
	const t = s.files;
	const w = t.change('FileCopy', DENIED);
	const from = t.resolve(pathArg(s, source));
	const to = t.resolve(pathArg(s, destination));
	if (t.opened(from).some((f) => f.mode !== 'Input') || t.isOpen(to)) throw new VbaRuntimeError(55);
	return copyFile(t, w, from, to, true, DENIED);
}
