// The VBA library catalogue: one case-insensitive lookup over functions, constants and objects.
import { LIBRARY_CONSTANTS } from './constants';
import type { LibraryEntry, LibraryObject } from './entry';
import { LIBRARY_FUNCTIONS } from './functions';

export * from './entry';
export { LIBRARY_CONSTANTS } from './constants';
export { LIBRARY_FUNCTIONS } from './functions';

const OBJECTS: readonly LibraryObject[] = [
	{ kind: 'object', name: 'Err' },
	{ kind: 'object', name: 'Debug' },
	{ kind: 'object', name: 'VBA' },
];

const TABLE = new Map<string, LibraryEntry>();
for (const entry of [...LIBRARY_FUNCTIONS, ...LIBRARY_CONSTANTS, ...OBJECTS])
	TABLE.set(entry.name.toLowerCase(), entry);

/** The library entry a name refers to (`Left`, `left$`, `vbCrLf`, `Err`), case-insensitively. */
export const libraryEntry = (name: string): LibraryEntry | undefined =>
	TABLE.get(name.toLowerCase());

/** Every entry, for executors that build a dispatch table up front. */
export const libraryEntries = (): IterableIterator<LibraryEntry> => TABLE.values();
