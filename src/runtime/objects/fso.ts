// Scripting.FileSystemObject and its File, Folder, Files and Folders objects, over the session's
// platform. The path functions work everywhere (they only read text); everything that touches
// files raises 445 without a platform file system, and GetStandardStream without a platform console.
// Behaviour captured from Excel (file_fso_* cases).
import { raise } from '../errors';
import { absolutePath } from '../files/absolute';
import { hasWildcard } from '../files/paths';
import { andThen, type FileWork } from '../files/work';
import { hostClass } from '../host-class';
import type { MaybePromise } from '../host';
import type { VbaFilePath, VbaObjectFactory } from '../platform';
import type { VbaSession } from '../session';
import { vBool, vObj, vStr, type Value } from '../value';
import {
	baseNameOf,
	buildPath,
	driveOf,
	extensionOf,
	fileNameOf,
	parentOf,
	tempName,
} from './fso-paths';
import { copyFile, copyTree, deleteFile, deleteTree, matches, move, targetOf } from './fso-ops';
import { createTextFile, done, flag, num, stat, text, textStream, work } from './fso-common';
import { driveExists, drivesObject, fileVersion, getDrive, specialFolder } from './fso-drives';
import { createFolder, makeFile, makeFolder } from './fso-items';
import { standardStream } from './standard-streams';

/** Runs `f` on every file (or folder) a name or pattern matches; `none` when there is none. */
function each1(
	s: VbaSession,
	what: string,
	spec: string,
	kind: 'file' | 'directory',
	none: number,
	f: (w: FileWork, p: VbaFilePath) => MaybePromise<void>,
) {
	const w = work(s, what);
	return andThen(matches(s, w, spec, kind), (list) => {
		if (list.length === 0) raise(none);
		return andThen(
			w.each(list, (p) => f(w, p)),
			done,
		);
	});
}

const pure = (f: (p: string) => string) => ({
	params: ['Path'],
	required: 1,
	get: (st: FsoState, [p]: readonly Value[]) => vStr(f(text(st.session, p))),
});

interface FsoState {
	readonly session: VbaSession;
}

const exists = (
	st: FsoState,
	p: Value | undefined,
	kind: 'file' | 'directory',
): MaybePromise<Value> => {
	st.session.files.fs(kind === 'file' ? 'FileExists' : 'FolderExists');
	let path: VbaFilePath;
	try {
		path = st.session.files.resolve(text(st.session, p));
	} catch {
		return vBool(false);
	}
	return andThen(work(st.session, 'FileExists').stat(path), (s) => vBool(s?.kind === kind));
};

/** Where CopyFile and the like put `from`, one match of the source `p`, given the destination `d`. */
const targetFor = (
	st: FsoState,
	w: FileWork,
	from: VbaFilePath,
	p: Value | undefined,
	d: Value | undefined,
): MaybePromise<VbaFilePath> =>
	targetOf(st.session, w, from, text(st.session, d), hasWildcard(text(st.session, p)));

const makeFso = hostClass<FsoState>({
	name: 'FileSystemObject',
	members: {
		BuildPath: {
			params: ['Path', 'Name'],
			required: 2,
			get: (st, [p, n]) => vStr(buildPath(text(st.session, p), text(st.session, n))),
		},
		GetFileName: pure(fileNameOf),
		GetBaseName: pure(baseNameOf),
		GetExtensionName: pure(extensionOf),
		GetParentFolderName: pure(parentOf),
		GetDriveName: pure(driveOf),
		GetTempName: { params: [], get: () => vStr(tempName()) },
		GetAbsolutePathName: {
			params: ['Path'],
			required: 1,
			get: (st, [p]) => {
				const { drive, cwd } = st.session.files;
				return vStr(absolutePath(text(st.session, p), drive, cwd));
			},
		},
		FileExists: { params: ['FileSpec'], required: 1, get: (st, [p]) => exists(st, p, 'file') },
		FolderExists: {
			params: ['FolderSpec'],
			required: 1,
			get: (st, [p]) => exists(st, p, 'directory'),
		},
		DriveExists: {
			params: ['DriveSpec'],
			required: 1,
			get: (st, [d]) => vBool(driveExists(st.session, text(st.session, d))),
		},
		GetFile: {
			params: ['FilePath'],
			required: 1,
			get: (st, [p]) => {
				const it = { session: st.session, path: st.session.files.resolve(text(st.session, p)) };
				return andThen(stat(it, 'file', 53), () => vObj(makeFile(it)));
			},
		},
		GetFolder: {
			params: ['FolderPath'],
			required: 1,
			get: (st, [p]) => {
				const it = { session: st.session, path: st.session.files.resolve(text(st.session, p)) };
				return andThen(stat(it, 'directory', 76), () => vObj(makeFolder(it)));
			},
		},
		CreateFolder: {
			params: ['Path'],
			required: 1,
			get: (st, [p]) => createFolder(st.session, st.session.files.resolve(text(st.session, p))),
		},
		CreateTextFile: {
			params: ['FileName', 'Overwrite', 'Unicode'],
			required: 1,
			get: (st, [p, o, u]) =>
				createTextFile(
					st.session,
					st.session.files.resolve(text(st.session, p)),
					flag(st.session, o, true),
					flag(st.session, u, false),
				),
		},
		OpenTextFile: {
			params: ['FileName', 'IOMode', 'Create', 'Format'],
			required: 1,
			get: (st, [p, m, c, f]) =>
				textStream(
					st.session,
					st.session.files.resolve(text(st.session, p)),
					num(st.session, m, 1),
					flag(st.session, c, false),
					num(st.session, f, 0),
				),
		},
		DeleteFile: {
			params: ['FileSpec', 'Force'],
			required: 1,
			call: (st, [p, f]) =>
				each1(st.session, 'DeleteFile', text(st.session, p), 'file', 53, (w, path) =>
					deleteFile(st.session, w, path, flag(st.session, f, false)),
				),
		},
		DeleteFolder: {
			params: ['FolderSpec', 'Force'],
			required: 1,
			call: (st, [p, f]) =>
				each1(st.session, 'DeleteFolder', text(st.session, p), 'directory', 76, (w, path) =>
					deleteTree(st.session, w, path, flag(st.session, f, false)),
				),
		},
		CopyFile: {
			params: ['Source', 'Destination', 'OverWriteFiles'],
			required: 2,
			call: (st, [p, d, o]) =>
				each1(st.session, 'CopyFile', text(st.session, p), 'file', 53, (w, from) =>
					andThen(targetFor(st, w, from, p, d), (to) =>
						copyFile(st.session, w, from, to, flag(st.session, o, true)),
					),
				),
		},
		MoveFile: {
			params: ['Source', 'Destination'],
			required: 2,
			call: (st, [p, d]) =>
				each1(st.session, 'MoveFile', text(st.session, p), 'file', 53, (w, from) =>
					andThen(targetFor(st, w, from, p, d), (to) => move(st.session, w, from, to)),
				),
		},
		CopyFolder: {
			params: ['Source', 'Destination', 'OverWriteFiles'],
			required: 2,
			call: (st, [p, d, o]) =>
				each1(st.session, 'CopyFolder', text(st.session, p), 'directory', 76, (w, from) =>
					andThen(targetFor(st, w, from, p, d), (to) =>
						copyTree(st.session, w, from, to, flag(st.session, o, true)),
					),
				),
		},
		MoveFolder: {
			params: ['Source', 'Destination'],
			required: 2,
			call: (st, [p, d]) =>
				each1(st.session, 'MoveFolder', text(st.session, p), 'directory', 76, (w, from) =>
					andThen(targetFor(st, w, from, p, d), (to) => move(st.session, w, from, to)),
				),
		},
		Drives: { params: [], get: (st) => drivesObject(st.session, makeFolder) },
		GetDrive: {
			params: ['DriveSpec'],
			required: 1,
			get: (st, [d]) => getDrive(st.session, text(st.session, d), makeFolder),
		},
		GetSpecialFolder: {
			params: ['SpecialFolder'],
			required: 1,
			get: (st, [which]) => specialFolder(st.session, which, makeFolder),
		},
		GetStandardStream: {
			params: ['StandardStreamType', 'Unicode'],
			required: 1,
			get: (st, [type, u]) =>
				standardStream(st.session, num(st.session, type, 0), flag(st.session, u, false)),
		},
		GetFileVersion: {
			params: ['FileName'],
			required: 1,
			get: (st, [p]) => fileVersion(st.session, st.session.files.resolve(text(st.session, p))),
		},
	},
});

/** `CreateObject("Scripting.FileSystemObject")`. */
export const createFileSystemObject: VbaObjectFactory = (session) => makeFso({ session });
