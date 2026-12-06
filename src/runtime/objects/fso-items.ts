// The File, Folder, Files and Folders objects of Scripting.FileSystemObject, and the helpers the
// FileSystemObject itself shares with them (argument conversion, CreateFolder, CreateTextFile).
import { toLng, toStr } from '../coerce';
import { VbaRuntimeError, notSupported, raise } from '../errors';
import { makeFolder as makeFolderEntry } from '../files/changes';
import { fileDate } from '../files/ops';
import { childPath, displayPath } from '../files/paths';
import { andThen, type FileWork } from '../files/work';
import { hostClass } from '../host-class';
import type { MaybePromise, VbaObject } from '../host';
import type { VbaFilePath } from '../platform';
import type { VbaSession } from '../session';
import { EMPTY, NOTHING, given, vBool, vLng, vObj, vStr, type Value } from '../value';
import {
	DENIED,
	copyFile,
	copyTree,
	deleteFile,
	deleteTree,
	move,
	targetOf,
	treeSize,
} from './fso-ops';
import { openTextStream, type IoMode } from './text-stream';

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
const pathText = (it: Item): string => displayPath(it.path, it.session.files.drive);
const dateOf = fileDate;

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

/** Members File and Folder share. */
function common(kind: 'file' | 'directory', missing: number) {
	return {
		Name: { get: (it: Item) => vStr(it.path.at(-1) ?? '') },
		Path: { get: (it: Item) => vStr(pathText(it)) },
		ShortName: { get: (it: Item) => vStr(it.path.at(-1) ?? '') },
		ShortPath: { get: (it: Item) => vStr(pathText(it)) },
		DateCreated: {
			get: (it: Item) => andThen(stat(it, kind, missing), (st) => dateOf(it.session, st.modified)),
		},
		DateLastModified: {
			get: (it: Item) => andThen(stat(it, kind, missing), (st) => dateOf(it.session, st.modified)),
		},
		DateLastAccessed: {
			get: (it: Item) => andThen(stat(it, kind, missing), (st) => dateOf(it.session, st.modified)),
		},
		Attributes: {
			get: (it: Item) =>
				andThen(stat(it, kind, missing), (st) =>
					vLng(
						(st.readOnly ? 1 : 0) |
							(st.hidden ? 2 : 0) |
							(kind === 'directory' ? 16 : st.archive !== false ? 32 : 0),
					),
				),
		},
		ParentFolder: {
			params: [],
			get: (it: Item) =>
				it.path.length === 0
					? NOTHING
					: vObj(makeFolder({ session: it.session, path: it.path.slice(0, -1) })),
		},
		Drive: { get: () => notSupported('Drive') },
		Type: { get: () => notSupported('Type') },
	};
}

export const makeFile: (it: Item) => VbaObject = hostClass<Item>({
	name: 'File',
	defaultMember: 'Path',
	members: {
		...common('file', 53),
		Size: { get: (it) => andThen(stat(it, 'file', 53), (st) => vLng(st.size)) },
		Copy: {
			params: ['Destination', 'OverWriteFiles'],
			required: 1,
			call: (it, [d, o]) => {
				const w = work(it.session, 'Copy');
				return andThen(targetOf(it.session, w, it.path, text(it.session, d)), (to) =>
					andThen(copyFile(it.session, w, it.path, to, flag(it.session, o, true)), done),
				);
			},
		},
		Move: {
			params: ['Destination'],
			required: 1,
			call: (it, [d]) => moveItem(it, d),
		},
		Delete: {
			params: ['Force'],
			call: (it, [f]) =>
				andThen(
					deleteFile(it.session, work(it.session), it.path, flag(it.session, f, false)),
					done,
				),
		},
		OpenAsTextStream: {
			params: ['IOMode', 'Format'],
			get: (it, [m, f]) =>
				textStream(it.session, it.path, num(it.session, m, 1), false, num(it.session, f, 0)),
		},
	},
});

/** A Files or Folders collection: the folder's entries of one kind, read when asked. */
interface Listing extends Item {
	readonly kind: 'file' | 'directory';
}

function entries(l: Listing): MaybePromise<VbaFilePath[]> {
	const w = work(l.session, 'Files');
	return andThen(w.needFolder(l.path), () =>
		andThen(w.list(l.path), (list) =>
			list.filter((e) => e.kind === l.kind && !e.hidden).map((e) => childPath(l.path, e.name)),
		),
	);
}

function itemOf(l: Listing, path: VbaFilePath): Value {
	const it = { session: l.session, path };
	return vObj(l.kind === 'file' ? makeFile(it) : makeFolder(it));
}

function listing(name: 'Files' | 'Folders') {
	return hostClass<Listing>({
		name,
		defaultMember: 'Item',
		members: {
			Count: { get: (l) => andThen(entries(l), (list) => vLng(list.length)) },
			Item: {
				params: ['Key'],
				required: 1,
				get: (l, [k]) =>
					andThen(entries(l), (list) => {
						const key = text(l.session, k).toUpperCase();
						const found = list.find((p) => (p.at(-1) as string).toUpperCase() === key);
						if (!found) throw new VbaRuntimeError(l.kind === 'file' ? 53 : 76);
						return itemOf(l, found);
					}),
			},
			...(name === 'Folders'
				? {
						Add: {
							params: ['Name'],
							required: 1,
							get: (l: Listing, [n]: readonly Value[]) =>
								createFolder(l.session, l.session.files.resolve(text(l.session, n), false, l.path)),
						},
					}
				: {}),
		},
		enumerate: (l) => {
			const list = entries(l);
			if (!(list instanceof Promise)) return list.map((p) => itemOf(l, p));
			return (async function* () {
				for (const p of await list) yield itemOf(l, p);
			})();
		},
	});
}

const makeFiles = listing('Files');
const makeFolders = listing('Folders');

/** `CreateFolder`: 58 when something is there, 76 without its parent. */
export function createFolder(s: VbaSession, path: VbaFilePath): MaybePromise<Value> {
	const w = s.files.change('CreateFolder', DENIED);
	return andThen(makeFolderEntry(w, path, 58, DENIED), () =>
		vObj(makeFolder({ session: s, path })),
	);
}

/** `Move` of a File or Folder: the object then names its new place. */
function moveItem(it: Item, d: Value | undefined): MaybePromise<Value> {
	const w = work(it.session, 'Move');
	return andThen(targetOf(it.session, w, it.path, text(it.session, d)), (to) =>
		andThen(move(it.session, w, it.path, to), () => {
			it.path = to;
			return EMPTY;
		}),
	);
}

export const makeFolder: (it: Item) => VbaObject = hostClass<Item>({
	name: 'Folder',
	defaultMember: 'Path',
	members: {
		...common('directory', 76),
		Size: {
			get: (it) =>
				andThen(stat(it, 'directory', 76), () =>
					andThen(treeSize(work(it.session), it.path), vLng),
				),
		},
		IsRootFolder: { get: (it) => vBool(it.path.length === 0) },
		Files: {
			params: [],
			get: (it) => vObj(makeFiles({ session: it.session, path: it.path, kind: 'file' })),
		},
		SubFolders: {
			params: [],
			get: (it) => vObj(makeFolders({ session: it.session, path: it.path, kind: 'directory' })),
		},
		Copy: {
			params: ['Destination', 'OverWriteFiles'],
			required: 1,
			call: (it, [d, o]) => {
				const w = work(it.session, 'Copy');
				return andThen(targetOf(it.session, w, it.path, text(it.session, d)), (to) =>
					andThen(copyTree(it.session, w, it.path, to, flag(it.session, o, true)), done),
				);
			},
		},
		Move: {
			params: ['Destination'],
			required: 1,
			call: (it, [d]) => moveItem(it, d),
		},
		Delete: {
			params: ['Force'],
			call: (it, [f]) =>
				andThen(
					deleteTree(it.session, work(it.session), it.path, flag(it.session, f, false)),
					done,
				),
		},
		CreateTextFile: {
			params: ['FileName', 'Overwrite', 'Unicode'],
			required: 1,
			get: (it, [n, o, u]) =>
				createTextFile(
					it.session,
					it.session.files.resolve(text(it.session, n), false, it.path),
					flag(it.session, o, true),
					flag(it.session, u, false),
				),
		},
	},
});
