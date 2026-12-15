// The VBA library catalogue: one case-insensitive lookup over functions, constants and objects.
import { CONSTANTS_MODULE, LIBRARY_CONSTANTS } from './constants';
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
	INFORMATION,
	INTERACTION_EXPRESSIONS,
	LIBRARY_FUNCTIONS,
	MATH,
	STRINGS,
} from './functions';

export * from './entry';
export { BASIC_CONSTANTS, BASIC_FUNCTIONS } from './basic';
export { LIBRARY_CONSTANTS } from './constants';
export { LIBRARY_FUNCTIONS } from './functions';

const OBJECTS: readonly LibraryObject[] = [
	{ kind: 'object', name: 'Err' },
	{ kind: 'object', name: 'Debug' },
	{ kind: 'object', name: 'VBA' },
];

/** Use the same declarations for both qualified and unqualified member lookup. */
type LibraryMember = LibraryConstant | LibraryFunction;
const MODULES: Record<LibraryModuleName, readonly LibraryMember[]> = {
	Constants: CONSTANTS_MODULE,
	Strings: STRINGS,
	DateTime: DATES,
	Conversion: CONVERSION,
	Math: MATH,
	Financial: FINANCIAL,
	Information: INFORMATION,
	Interaction: INTERACTION_EXPRESSIONS,
};
const MEMBERS = new Map<string, ReadonlyMap<string, LibraryMember>>();
const TABLE = new Map<string, LibraryEntry>();
for (const name of Object.keys(MODULES) as LibraryModuleName[]) {
	TABLE.set(name.toLowerCase(), { kind: 'object', name });
	MEMBERS.set(name, new Map(MODULES[name].map((entry) => [entry.name.toLowerCase(), entry])));
}
for (const entry of [...LIBRARY_FUNCTIONS, ...LIBRARY_CONSTANTS, ...OBJECTS])
	TABLE.set(entry.name.toLowerCase(), entry);

/** The library entry a name refers to (`Left`, `left$`, `vbCrLf`, `Err`), case-insensitively. */
export const libraryEntry = (name: string): LibraryEntry | undefined =>
	TABLE.get(name.toLowerCase());

/** Whether an object entry represents a library module, rather than a runtime object. */
export const isLibraryModule = (name: LibraryObject['name']): name is LibraryModuleName =>
	MEMBERS.has(name);

/** Resolve the VBA root or a module's own members. Modules never fall back to the root. */
export const libraryMember = (
	owner: 'VBA' | LibraryModuleName,
	name: string,
): LibraryEntry | undefined =>
	owner === 'VBA' ? libraryEntry(name) : MEMBERS.get(owner)?.get(name.toLowerCase());

/** Every entry, for executors that build a dispatch table up front. */
export const libraryEntries = (): IterableIterator<LibraryEntry> => TABLE.values();
