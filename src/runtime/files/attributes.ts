// File attributes as the numbers GetAttr, SetAttr, Dir and the Scripting objects use, and as the
// flags a platform keeps.
import type { VbaFileAttributes, VbaFileStat } from '../platform';

const READ_ONLY = 1;
const HIDDEN = 2;
const SYSTEM = 4;
const DIRECTORY = 16;
const ARCHIVE = 32;

/** What SetAttr takes: read-only, hidden, system and archive. */
const SETTABLE = READ_ONLY | HIDDEN | SYSTEM | ARCHIVE;

/** The attributes of an entry as one number; a file's archive flag is set unless it says not. */
export const attributeNumber = (st: VbaFileStat): number =>
	(st.readOnly ? READ_ONLY : 0) |
	(st.hidden ? HIDDEN : 0) |
	(st.system ? SYSTEM : 0) |
	(st.kind === 'directory' ? DIRECTORY : st.archive !== false ? ARCHIVE : 0);

/** Whether a number holds only attributes SetAttr documents. */
export const isSettable = (attributes: number): boolean => (attributes & ~SETTABLE) === 0;

/** The flags a number sets; the ones no program can set are left out. */
export const attributeFlags = (attributes: number): VbaFileAttributes => ({
	readOnly: (attributes & READ_ONLY) !== 0,
	hidden: (attributes & HIDDEN) !== 0,
	system: (attributes & SYSTEM) !== 0,
	archive: (attributes & ARCHIVE) !== 0,
});

/** Whether `Dir(pathname, attributes)` returns an entry: folders, hidden and system files only when asked. */
export const isListed = (e: VbaFileStat, attributes: number): boolean =>
	(e.kind === 'file' || (attributes & DIRECTORY) !== 0) &&
	(!e.hidden || (attributes & HIDDEN) !== 0) &&
	(!e.system || (attributes & SYSTEM) !== 0);

/** The flags of an entry with read-only cleared, the others as they were. */
export const withoutReadOnly = (st: VbaFileStat, keepsSystem = false): VbaFileAttributes => ({
	readOnly: false,
	hidden: st.hidden ?? false,
	archive: st.archive ?? true,
	system: keepsSystem && (st.system ?? false),
});
