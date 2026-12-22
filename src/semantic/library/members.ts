// The members of the built-in classes a variable can be declared with (`As Collection`,
// `As Scripting.Dictionary`) and of `Err` and `Debug`, from Microsoft's public reference: the
// binder refuses a name an early-bound object cannot have, and a missing required argument.
import type { ObjectType } from '../types';

/** The members of one class: lower-case name to the number of leading required arguments. */
export type ClassMembers = ReadonlyMap<string, number>;

/** `Name` or `Name:required`, separated by spaces. */
const members = (list: string): ClassMembers =>
	new Map(
		list.split(' ').map((each) => {
			const [name = '', required = '0'] = each.split(':');
			return [name.toLowerCase(), Number(required)];
		}),
	);

const ITEM =
	'Attributes DateCreated DateLastAccessed DateLastModified Drive Name ParentFolder Path ShortName ShortPath Size Type Copy:1 Delete Move:1';

const COLLECTION = members('Add:1 Count Item:1 Remove:1');
const ERR = members('Clear Description HelpContext HelpFile LastDllError Number Raise:1 Source');
const DEBUG = members('Assert:1 Print');

const SCRIPTING: Readonly<Record<string, ClassMembers>> = {
	dictionary: members(
		'Add:2 CompareMode Count Exists:1 HashVal:1 Item:1 Items Key:1 Keys Remove:1 RemoveAll',
	),
	drive: members(
		'AvailableSpace DriveLetter DriveType FileSystem FreeSpace IsReady Path RootFolder SerialNumber ShareName TotalSize VolumeName',
	),
	drives: members('Count Item:1'),
	file: members(`${ITEM} OpenAsTextStream`),
	files: members('Count Item:1'),
	filesystemobject: members(
		'BuildPath:2 CopyFile:2 CopyFolder:2 CreateFolder:1 CreateTextFile:1 DeleteFile:1 DeleteFolder:1 DriveExists:1 Drives FileExists:1 FolderExists:1 GetAbsolutePathName:1 GetBaseName:1 GetDrive:1 GetDriveName:1 GetExtensionName:1 GetFile:1 GetFileName:1 GetFileVersion:1 GetFolder:1 GetParentFolderName:1 GetSpecialFolder:1 GetStandardStream:1 GetTempName MoveFile:2 MoveFolder:2 OpenTextFile:1',
	),
	folder: members(`${ITEM} CreateTextFile:1 Files IsRootFolder SubFolders`),
	folders: members('Add:1 Count Item:1'),
	textstream: members(
		'AtEndOfLine AtEndOfStream Close Column Line Read:1 ReadAll ReadLine Skip:1 SkipLine Write:1 WriteBlankLines:1 WriteLine',
	),
};

/**
 * The members of the built-in class a type names, or undefined when the type is not certainly one:
 * an unqualified Scripting name (`As Folder`) may belong to a library of the host.
 */
export function builtInMembers(type: ObjectType): ClassMembers | undefined {
	if (type.classModule !== null || type.dataStruct !== undefined || type.className === null)
		return undefined;
	const name = (type.qualifiedName ?? type.className).toLowerCase();
	if (name === 'collection' || name === 'vba.collection') return COLLECTION;
	if (name === 'errobject' || name === 'vba.errobject') return ERR;
	const [library, member, ...more] = name.split('.');
	if (library !== 'scripting' || member === undefined || more.length > 0) return undefined;
	return Object.hasOwn(SCRIPTING, member) ? SCRIPTING[member] : undefined;
}

/** The members of the `Err` and `Debug` objects. */
export const objectMembers = (name: 'Err' | 'Debug'): ClassMembers =>
	name === 'Err' ? ERR : DEBUG;

/** Whether a class has a member. Hidden names (`[_NewEnum]`) are left to run time. */
export const hasMember = (known: ClassMembers, name: string): boolean =>
	name.startsWith('_') || known.has(name.toLowerCase());
