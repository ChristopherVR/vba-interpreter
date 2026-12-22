// The VBA library catalogue: one case-insensitive lookup over functions, constants and objects.
import { CONSTANTS_MODULE, ENUM_MEMBERS, LIBRARY_CONSTANTS } from './constants';
import type { LibraryEnumName } from './enums';
import { SCRIPTING_CONSTANTS, SCRIPTING_ENUMS, scriptingEnum } from './scripting';
import type {
	LibraryConstant,
	LibraryEntry,
	LibraryFunction,
	LibraryModuleName,
	LibraryObject,
} from './entry';
import {
	CONVERSION,
	DATES,
	FINANCIAL,
	FILES,
	INFORMATION_MODULE,
	INTERACTION,
	LIBRARY_FUNCTIONS,
	MATH,
	STRINGS,
} from './functions';

export * from './entry';
export { BASIC_CONSTANTS, BASIC_FUNCTIONS } from './basic';
export { LIBRARY_CONSTANTS } from './constants';
export { LIBRARY_ENUMS, type LibraryEnumName } from './enums';
export { SCRIPTING_CONSTANTS, scriptingEnum, usesScripting } from './scripting';
export { LIBRARY_FUNCTIONS } from './functions';

const ERR: LibraryObject = { kind: 'object', name: 'Err' };
const OBJECTS: readonly LibraryObject[] = [
	ERR,
	{ kind: 'object', name: 'Debug' },
	{ kind: 'object', name: 'VBA' },
];

/** Use the same declarations for both qualified and unqualified member lookup. */
type LibraryMember = LibraryConstant | LibraryFunction | LibraryObject;
const HIDDEN = new Set(['Input', 'Input$', 'InputB', 'InputB$']);
const MODULES: Record<LibraryModuleName, readonly LibraryMember[]> = {
	Constants: CONSTANTS_MODULE,
	Strings: STRINGS,
	DateTime: DATES,
	Conversion: CONVERSION,
	Math: MATH,
	Financial: FINANCIAL,
	Information: [...INFORMATION_MODULE, ERR],
	Interaction: INTERACTION,
	// Input and InputB belong to a hidden module: they have no module qualifier.
	FileSystem: FILES.filter((entry) => !HIDDEN.has(entry.name)),
};
const MEMBERS = new Map<string, ReadonlyMap<string, LibraryMember>>();
const TABLE = new Map<string, LibraryEntry>();
for (const name of Object.keys(MODULES) as LibraryModuleName[]) {
	TABLE.set(name.toLowerCase(), { kind: 'object', name });
	MEMBERS.set(name, new Map(MODULES[name].map((entry) => [entry.name.toLowerCase(), entry])));
}
for (const [name, members] of ENUM_MEMBERS) {
	TABLE.set(name.toLowerCase(), { kind: 'object', name: name as LibraryEnumName });
	MEMBERS.set(name, new Map(members.map((entry) => [entry.name.toLowerCase(), entry])));
}
for (const entry of [...LIBRARY_FUNCTIONS, ...LIBRARY_CONSTANTS, ...OBJECTS])
	TABLE.set(entry.name.toLowerCase(), entry);

/** The library entry a name refers to (`Left`, `left$`, `vbCrLf`, `Err`), case-insensitively. */
export const libraryEntry = (name: string): LibraryEntry | undefined =>
	TABLE.get(name.toLowerCase());

/** Whether an object entry is a qualifier (a module or enumeration), not a runtime object. */
export const isLibraryModule = (
	name: LibraryObject['name'],
): name is LibraryModuleName | LibraryEnumName => MEMBERS.has(name);

/** Resolve the VBA root or a module's own members. Modules never fall back to the root. */
export const libraryMember = (
	owner: 'VBA' | LibraryModuleName | LibraryEnumName,
	name: string,
): LibraryEntry | undefined =>
	owner === 'VBA' ? libraryEntry(name) : MEMBERS.get(owner)?.get(name.toLowerCase());

/** The canonical name of an enumeration of the library (`VbMsgBoxResult`), else undefined. */
export const libraryEnum = (name: string): LibraryEnumName | undefined => {
	const entry = TABLE.get(name.toLowerCase());
	return entry?.kind === 'object' && ENUM_MEMBERS.has(entry.name)
		? (entry.name as LibraryEnumName)
		: undefined;
};

/** A member of the Scripting library's qualifier, or of one of its enumerations. */
export function scriptingMember(owner: LibraryObject, name: string): LibraryEntry | undefined {
	if (owner.scriptingEnum) return SCRIPTING_ENUMS.get(owner.scriptingEnum)?.get(name.toLowerCase());
	const enumeration = scriptingEnum(name);
	if (enumeration)
		return { kind: 'object', name: 'Scripting', scriptingEnum: enumeration.toLowerCase() };
	return SCRIPTING_CONSTANTS.get(name.toLowerCase());
}

/** The qualifier `Scripting`, for a project that references the library. */
export const SCRIPTING: LibraryObject = { kind: 'object', name: 'Scripting' };

/** Every entry, for executors that build a dispatch table up front. */
export const libraryEntries = (): IterableIterator<LibraryEntry> => TABLE.values();
