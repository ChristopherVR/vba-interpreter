// The Drive and Drives objects of Scripting.FileSystemObject, its special folders, and what it says
// about a file's type and version. A platform has one drive; what only a real disk knows (its size,
// serial number, volume name) comes from the platform's `driveInfo`, else error 445.
import { VbaRuntimeError, notSupported, raise } from '../errors';
import { denying } from '../files/changes';
import { andThen } from '../files/work';
import type { MaybePromise, VbaObject } from '../host';
import { hostClass, type MemberDef } from '../host-class';
import type { VbaDriveInfo, VbaFilePath } from '../platform';
import type { VbaSession } from '../session';
import { vBool, vDbl, vLng, vObj, vStr, type Value } from '../value';
import { num, text, work, type Item } from './fso-common';
import { DENIED } from './fso-ops';
import { driveOf, extensionOf } from './fso-paths';

/** Makes a Folder object (fso-items.ts, which itself needs this module). */
type MakeFolder = (it: Item) => VbaObject;

interface DriveState {
	readonly session: VbaSession;
	readonly folder: MakeFolder;
}

const path = (d: DriveState): string => `${d.session.files.drive.toUpperCase()}:`;

function info<K extends keyof VbaDriveInfo>(
	name: string,
	key: K,
	make: (v: NonNullable<VbaDriveInfo[K]>) => Value,
	otherwise?: Value,
): MemberDef<DriveState> {
	return {
		params: [],
		get: (d) => {
			const w = work(d.session, `Drive.${name}`);
			w.check();
			return andThen(w.fs.driveInfo?.(), (all) => {
				const v = all?.[key];
				if (v !== undefined && v !== null) return make(v as NonNullable<VbaDriveInfo[K]>);
				return otherwise ?? notSupported(`Drive.${name}`);
			});
		},
	};
}

const makeDriveObject = hostClass<DriveState>({
	name: 'Drive',
	defaultMember: 'Path',
	// Every `File.Drive` is the same drive to `Is`.
	identity: (d) => d.session.files,
	members: {
		DriveLetter: { params: [], get: (d) => vStr(path(d).slice(0, 1)) },
		Path: { params: [], get: (d) => vStr(path(d)) },
		RootFolder: {
			params: [],
			get: (d) => vObj(d.folder({ session: d.session, path: [] })),
		},
		IsReady: { params: [], get: () => vBool(true) },
		ShareName: { params: [], get: () => vStr('') },
		// Fixed, unless the platform says otherwise.
		DriveType: info('DriveType', 'driveType', vLng, vLng(2)),
		FileSystem: info('FileSystem', 'fileSystem', vStr),
		VolumeName: {
			...info('VolumeName', 'volumeName', vStr),
			let: (d, _, v) => {
				const name = text(d.session, v);
				const w = d.session.files.change('Drive.VolumeName', DENIED);
				w.check();
				if (!w.fs.setVolumeName) return notSupported('Changing Drive.VolumeName');
				return denying(DENIED, () => w.fs.setVolumeName?.(name));
			},
		},
		SerialNumber: info('SerialNumber', 'serialNumber', (n) => vLng(n | 0)),
		TotalSize: info('TotalSize', 'totalSize', vDbl),
		FreeSpace: info('FreeSpace', 'freeSpace', vDbl),
		AvailableSpace: info('AvailableSpace', 'freeSpace', vDbl),
	},
});

export function driveObject(session: VbaSession, folder: MakeFolder): Value {
	session.files.fs('Drive');
	return vObj(makeDriveObject({ session, folder }));
}

/** What names a drive: its letter, `C:` or its root `C:\`. */
const DRIVE_SPEC = /^([A-Za-z])(?::[\\/]?)?$/;

/** `DriveExists`: the one drive, by letter or root; a path below the root is no drive. */
export const driveExists = (session: VbaSession, spec: string): boolean =>
	DRIVE_SPEC.exec(spec)?.[1]?.toUpperCase() === session.files.drive.toUpperCase();

/** The one drive, by letter, `C:` or `C:\`: 5 for what is no drive, 68 for another letter. */
export function getDrive(session: VbaSession, spec: string, folder: MakeFolder): Value {
	const named = DRIVE_SPEC.exec(spec);
	if (!named) raise(driveOf(spec).startsWith('\\\\') ? 76 : 5);
	if ((named[1] as string).toUpperCase() !== session.files.drive.toUpperCase()) raise(68);
	return driveObject(session, folder);
}

const makeDrives = hostClass<DriveState>({
	name: 'Drives',
	defaultMember: 'Item',
	members: {
		Count: { params: [], get: () => vLng(1) },
		Item: {
			params: ['Key'],
			required: 1,
			get: (d, [k]) => getDrive(d.session, text(d.session, k), d.folder),
		},
	},
	enumerate: (d) => [driveObject(d.session, d.folder)],
});

export function drivesObject(session: VbaSession, folder: MakeFolder): Value {
	session.files.fs('Drives');
	return vObj(makeDrives({ session, folder }));
}

/** `GetSpecialFolder(0 | 1 | 2)`: the Windows, system and temporary folders of the platform. */
export function specialFolder(
	session: VbaSession,
	which: Value | undefined,
	folder: MakeFolder,
): Value {
	const kinds = ['windows', 'system', 'temporary'] as const;
	const kind = kinds[num(session, which, -1)];
	if (!kind) throw new VbaRuntimeError(5);
	const at = session.files.fs('GetSpecialFolder').specialFolders?.[kind];
	if (at === undefined) return notSupported(`The ${kind} folder`);
	return vObj(folder({ session, path: session.files.resolve(at) }));
}

/**
 * `File.Type`: Windows looks the description up in its registry. Without one, a file has the
 * description Windows shows for an extension nobody registered (`XYZ File`).
 */
export function fileType(name: string): string {
	const ext = extensionOf(name).toUpperCase();
	return ext === 'TXT' ? 'Text Document' : ext === '' ? 'File' : `${ext} File`;
}

/** The version resource's fixed part starts with this signature, then FILEVERSION as four words. */
const SIGNATURE = [0xbd, 0x04, 0xef, 0xfe];

/** `GetFileVersion`: the version in a program's resources, "" for a file without one. */
export function fileVersion(session: VbaSession, file: VbaFilePath): MaybePromise<Value> {
	const w = work(session, 'GetFileVersion');
	return andThen(w.needFile(file), (st) => {
		if (st.size > session.files.limits.maxFileBytes) raise(7);
		return andThen(w.read(file), (data) => vStr(versionIn(data)));
	});
}

export function versionIn(data: Uint8Array): string {
	if (data[0] !== 0x4d || data[1] !== 0x5a) return ''; // MZ
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	for (let i = 0; i + 16 <= data.length; i += 4) {
		if (!SIGNATURE.every((b, k) => data[i + k] === b)) continue;
		const word = (at: number) => view.getUint16(i + at, true);
		return [word(10), word(8), word(14), word(12)].join('.');
	}
	return '';
}
