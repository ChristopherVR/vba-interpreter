// The File, Folder, Files and Folders objects of Scripting.FileSystemObject, and the helpers the
// FileSystemObject itself shares with them (argument conversion, CreateFolder, CreateTextFile).
import { toLng, toStr } from '../coerce';
import { VbaRuntimeError, notSupported } from '../errors';
import { displayPath } from '../files/paths';
import { andThen } from '../files/table';
import { hostClass } from '../host-class';
import type { MaybePromise, VbaObject } from '../host';
import type { VbaFilePath } from '../platform';
import type { VbaSession } from '../session';
import { EMPTY, NOTHING, given, vBool, vDate, vLng, vObj, vStr, type Value } from '../value';
import {
	changing,
	copyFile,
	copyTree,
	deleteFile,
	deleteTree,
	listOf,
	move,
	statOf,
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
const dateOf = (s: VbaSession, d: Date): Value =>
	vDate(Math.round((d.getTime() + s.utcOffset(d) * 60000) / 1000) / 86400 + 25569);

/** The item's stat, or `missing` when it is not there (or is the other kind). */
export function stat(it: Item, kind: 'file' | 'directory', missing: number) {
	return andThen(statOf(it.session, 'FileSystemObject', it.path), (st) => {
		if (st?.kind !== kind) throw new VbaRuntimeError(missing);
		return st;
	});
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
	changing(s, 'CreateTextFile');
	return andThen(statOf(s, 'CreateTextFile', path), (st) => {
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
			call: (it, [d, o]) =>
				andThen(targetOf(it.session, 'Copy', it.path, text(it.session, d)), (to) =>
					andThen(copyFile(it.session, it.path, to, flag(it.session, o, true)), done),
				),
		},
		Move: {
			params: ['Destination'],
			required: 1,
			call: (it, [d]) =>
				andThen(targetOf(it.session, 'Move', it.path, text(it.session, d)), (to) =>
					andThen(move(it.session, it.path, to), () => {
						it.path = to;
						return EMPTY;
					}),
				),
		},
		Delete: {
			params: ['Force'],
			call: (it, [f]) => andThen(deleteFile(it.session, it.path, flag(it.session, f, false)), done),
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
	return andThen(statOf(l.session, 'Files', l.path), (st) => {
		if (st?.kind !== 'directory') throw new VbaRuntimeError(76);
		return andThen(listOf(l.session, 'Files', l.path), (list) =>
			list.filter((e) => e.kind === l.kind && !e.hidden).map((e) => [...l.path, e.name]),
		);
	});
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
								createFolder(l.session, [...l.path, text(l.session, n)]),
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

export function createFolder(s: VbaSession, path: VbaFilePath): MaybePromise<Value> {
	const fs = changing(s, 'CreateFolder');
	return andThen(fs.stat(path), (st) => {
		if (st) throw new VbaRuntimeError(58);
		return andThen(fs.stat(path.slice(0, -1)), (parent) => {
			if (parent?.kind !== 'directory') throw new VbaRuntimeError(76);
			return andThen(fs.makeDirectory(path), () => vObj(makeFolder({ session: s, path })));
		});
	});
}

export const makeFolder: (it: Item) => VbaObject = hostClass<Item>({
	name: 'Folder',
	defaultMember: 'Path',
	members: {
		...common('directory', 76),
		Size: {
			get: (it) =>
				andThen(stat(it, 'directory', 76), () => andThen(treeSize(it.session, it.path), vLng)),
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
			call: (it, [d, o]) =>
				andThen(targetOf(it.session, 'Copy', it.path, text(it.session, d)), (to) =>
					andThen(copyTree(it.session, it.path, to, flag(it.session, o, true)), done),
				),
		},
		Move: {
			params: ['Destination'],
			required: 1,
			call: (it, [d]) =>
				andThen(targetOf(it.session, 'Move', it.path, text(it.session, d)), (to) =>
					andThen(move(it.session, it.path, to), () => {
						it.path = to;
						return EMPTY;
					}),
				),
		},
		Delete: {
			params: ['Force'],
			call: (it, [f]) => andThen(deleteTree(it.session, it.path, flag(it.session, f, false)), done),
		},
		CreateTextFile: {
			params: ['FileName', 'Overwrite', 'Unicode'],
			required: 1,
			get: (it, [n, o, u]) =>
				createTextFile(
					it.session,
					[...it.path, text(it.session, n)],
					flag(it.session, o, true),
					flag(it.session, u, false),
				),
		},
	},
});
