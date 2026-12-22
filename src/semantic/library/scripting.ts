// The enumerations of the Microsoft Scripting Runtime (`Scripting.Dictionary`,
// `Scripting.FileSystemObject`), from its public reference. A project sees them only when it uses
// the library early bound (`As New Scripting.Dictionary`), as only a project with the reference can.
import { scalarType } from '../types';
import type { LibraryConstant } from './entry';

const ENUMS: Readonly<Record<string, Readonly<Record<string, number>>>> = {
	CompareMethod: { BinaryCompare: 0, TextCompare: 1, DatabaseCompare: 2 },
	IOMode: { ForReading: 1, ForWriting: 2, ForAppending: 8 },
	Tristate: { TristateTrue: -1, TristateFalse: 0, TristateMixed: -2, TristateUseDefault: -2 },
	SpecialFolderConst: { WindowsFolder: 0, SystemFolder: 1, TemporaryFolder: 2 },
	StandardStreamTypes: { StdIn: 0, StdOut: 1, StdErr: 2 },
	DriveTypeConst: { UnknownType: 0, Removable: 1, Fixed: 2, Remote: 3, CDRom: 4, RamDisk: 5 },
	FileAttribute: {
		Normal: 0,
		ReadOnly: 1,
		Hidden: 2,
		System: 4,
		Volume: 8,
		Directory: 16,
		Archive: 32,
		Alias: 1024,
		Compressed: 2048,
	},
};

const constants = (members: Readonly<Record<string, number>>): LibraryConstant[] =>
	Object.entries(members).map(([name, value]) => ({
		kind: 'constant',
		name,
		value,
		type: scalarType('Long'),
	}));

const table = (list: readonly LibraryConstant[]): ReadonlyMap<string, LibraryConstant> =>
	new Map(list.map((c) => [c.name.toLowerCase(), c]));

/** Every constant of the library, by lower-case name. */
export const SCRIPTING_CONSTANTS = table(Object.values(ENUMS).flatMap(constants));

/** The constants of each enumeration, by the enumeration's lower-case name. */
export const SCRIPTING_ENUMS: ReadonlyMap<string, ReadonlyMap<string, LibraryConstant>> = new Map(
	Object.entries(ENUMS).map(([name, members]) => [name.toLowerCase(), table(constants(members))]),
);

/** The enumeration's canonical name, when `name` is one. */
export const scriptingEnum = (name: string): string | undefined =>
	Object.keys(ENUMS).find((n) => n.toLowerCase() === name.toLowerCase());

/** An early-bound use of the library: only a project that references it can declare one. */
const EARLY_USE =
	/\b(?:As|New)[ \t]{1,64}(?:New[ \t]{1,64})?(?:Scripting[ \t]{0,8}\.|(?:Dictionary|FileSystemObject|TextStream)\b)/i;

/** Whether a module's source uses the Scripting library early bound. */
export const usesScripting = (source: string): boolean => EARLY_USE.test(source);
