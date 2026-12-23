// What a program may reach outside its own memory: files, environment variables, the clock and the
// objects `CreateObject` can make. A host passes a `VbaPlatform` to the session; every capability it
// leaves out stays refused with the error VBA gives when the feature is unavailable (445 for file
// statements, 429 for objects nobody registered). The runtime never reaches Node's or the
// browser's APIs itself: `vba-interpreter/node` and `vba-interpreter/browser` build platforms.
import type { MaybePromise, VbaObject } from './host';
import type { Ref } from './ref';
import type { VbaSession } from './session';
import type { Value } from './value';

/**
 * A path inside a platform's file system: the names under its root, in order, already checked by
 * the runtime (no `..`, no drive, no device names, no stream names, no wildcards). `[]` is the root.
 */
export type VbaFilePath = readonly string[];

/** What `stat` reports about a file or folder. */
export interface VbaFileStat {
	readonly kind: 'file' | 'directory';
	/** Bytes (0 for a folder). */
	readonly size: number;
	/** The last change, read back by `FileDateTime` in the session's time zone. */
	readonly modified: Date;
	readonly readOnly?: boolean;
	readonly hidden?: boolean;
	/** The system flag (`GetAttr` 4); absent means clear. */
	readonly system?: boolean;
	/** The archive flag of a file (`GetAttr` 32); absent means set, as on a new file. */
	readonly archive?: boolean;
	/**
	 * What the entry is whatever name reaches it (a device and inode number), when names can
	 * alias (8.3 short names, other casings): lets the runtime refuse to copy a folder into itself.
	 */
	readonly id?: string;
}

/** The flags `SetAttr` sets. */
export interface VbaFileAttributes {
	readonly readOnly: boolean;
	readonly hidden: boolean;
	readonly archive: boolean;
	/** True only on a file system that says it keeps the flag ({@link VbaFileSystem.keepsSystemFlag}). */
	readonly system?: boolean;
}

/** One entry of a folder listing. */
export interface VbaDirEntry extends VbaFileStat {
	/** The name as stored (its case kept). */
	readonly name: string;
}

/** The properties of a `Drive` object only the platform can know. */
export interface VbaDriveInfo {
	/** 0 unknown, 1 removable, 2 fixed (the default), 3 network, 4 CD-ROM, 5 RAM disk. */
	readonly driveType?: number;
	/** `NTFS`, `FAT32`, ... */
	readonly fileSystem?: string;
	readonly volumeName?: string;
	readonly serialNumber?: number;
	/** Bytes. */
	readonly totalSize?: number;
	readonly freeSpace?: number;
}

/** Limits a file system puts on what a program may hold or write. */
export interface VbaFileLimits {
	/** Largest file a program may open or write, in bytes (default 16 MiB). */
	readonly maxFileBytes: number;
	/** Most files open at once (default 64; VBA itself allows 511). */
	readonly maxOpenFiles: number;
	/**
	 * Most bytes all open files together may hold in memory (default 64 MiB): opening past it
	 * raises 7 (Out of memory), writing past it 61 (Disk full).
	 */
	readonly maxOpenBytes: number;
}

export const DEFAULT_FILE_LIMITS: VbaFileLimits = Object.freeze({
	maxFileBytes: 16 * 1024 * 1024,
	maxOpenFiles: 64,
	maxOpenBytes: 64 * 1024 * 1024,
});

/**
 * A file system as the runtime uses it: whole-file reads and writes plus folder operations. The
 * runtime keeps an open file's bytes in memory and writes them back on `Close`, at the end of a
 * run and on `Reset`/`End`, so every statement between is synchronous; only these calls may wait.
 *
 * Methods fail with `VbaRuntimeError`s carrying VBA's file error numbers: 53 file not found, 76
 * path not found, 58 file already exists, 75 path/file access error (a read-only file, a folder
 * in use, or any change on a read-only file system), 61 disk full. Paths arrive checked (see {@link VbaFilePath}); an implementation confines them under
 * its root and must not follow links out of it.
 */
export interface VbaFileSystem {
	/** False: every write, delete, rename and new folder fails with error 75 (Path/File access error). */
	readonly writable: boolean;
	/** The drive letter paths are shown with (`C:\data\a.txt`); default `C`. */
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
	/** The file or folder at `path`, or null when there is none. */
	stat(path: VbaFilePath): MaybePromise<VbaFileStat | null>;
	/** A file's bytes. */
	read(path: VbaFilePath): MaybePromise<Uint8Array>;
	/** Creates or replaces a file; its folder must exist (error 76). */
	write(path: VbaFilePath, data: Uint8Array): MaybePromise<void>;
	/** A folder's entries, in any order (`Dir` sorts them by name, without case, as NTFS lists them). */
	list(path: VbaFilePath): MaybePromise<readonly VbaDirEntry[]>;
	/** Deletes a file. */
	remove(path: VbaFilePath): MaybePromise<void>;
	makeDirectory(path: VbaFilePath): MaybePromise<void>;
	/** Deletes an empty folder (error 75 when it is not empty). */
	removeDirectory(path: VbaFilePath): MaybePromise<void>;
	/** Moves a file or folder; the target must not exist (error 58). */
	rename(from: VbaFilePath, to: VbaFilePath): MaybePromise<void>;
	/** What `FileSystemObject.GetDrive` tells about the drive; a value left out raises 445. */
	driveInfo?(): MaybePromise<VbaDriveInfo>;
	/** Assigning `Drive.VolumeName`; absent: error 445. */
	setVolumeName?(name: string): MaybePromise<void>;
	/** What `GetSpecialFolder` returns, as paths on this drive; one left out raises 445. */
	readonly specialFolders?: {
		readonly windows?: string;
		readonly system?: string;
		readonly temporary?: string;
	};
	/** `SetAttr`: sets the flags exactly as given (a flag it cannot keep is ignored,
	 * save the system flag, see {@link keepsSystemFlag}); absent means error 75. */
	setAttributes?(path: VbaFilePath, attributes: VbaFileAttributes): MaybePromise<void>;
	/**
	 * True when `setAttributes` keeps the system flag and `stat` and `list` report it. Without it
	 * a program that sets the flag gets error 445, and nothing is changed.
	 */
	readonly keepsSystemFlag?: boolean;
}

/**
 * Stands in for a DLL procedure. `args` has one reference per declared parameter, its value
 * converted to the declared type; setting one changes the caller's variable when it was passed
 * ByRef, or is a String variable passed ByVal (a DLL writes into its buffer). The result is
 * converted to the declared type.
 */
export type VbaDeclare = (args: readonly Ref[], session: VbaSession) => MaybePromise<Value | void>;

/** Makes the object `CreateObject("ProgId")` returns. Synchronous; its members may wait. */
export type VbaObjectFactory = (session: VbaSession) => VbaObject;

/**
 * The console `FileSystemObject.GetStandardStream` opens, as text: each member is one stream, and
 * one left out raises 445. The runtime makes the `TextStream` objects over them. Text a program
 * writes arrives as each `Write` runs, with CR LF line ends.
 */
export interface VbaStandardStreams {
	/**
	 * The next piece of standard input (a line with its end, or any other amount), or `""` at the
	 * end. Called only when a member needs more than it has; may wait for a user.
	 */
	readonly stdin?: () => MaybePromise<string>;
	/** Takes text written to standard output. */
	readonly stdout?: (text: string) => MaybePromise<void>;
	/** Takes text written to standard error. */
	readonly stderr?: (text: string) => MaybePromise<void>;
}

/**
 * Carries a value through the awaits of whatever it runs; an `AsyncLocalStorage` of Node, Bun or
 * Deno is one. With it a program knows a call that comes from a host member it is waiting for.
 */
export interface VbaAsyncContext {
	/** The value of the innermost `run` this code was started from; undefined outside one. */
	getStore(): unknown;
	run<T>(store: unknown, work: () => T): T;
}

/**
 * The capabilities a program runs with. Every field is optional and opt-in: an empty platform is
 * the sandbox (no files, no environment variables, the machine clock, only the built-in objects).
 */
export interface VbaPlatform {
	/** A name for diagnostics (`'sandbox'`, `'node'`, `'browser'`, a host's own). */
	readonly name: string;
	/** Files for `Open`, `Dir`, `Kill`, `FileSystemObject` and the rest; absent: error 445. */
	readonly files?: VbaFileSystem;
	/** `Environ(name)`; absent: every variable reads as "". */
	readonly environ?: (name: string) => string | undefined;
	/**
	 * What `Environ(n)` counts through: `"NAME=value"` entries, in order. Absent: `Environ(n)`
	 * reads as "" for every number.
	 */
	readonly environList?: () => readonly string[];
	/** What GetSetting and SaveSetting read and write; absent: error 445. */
	readonly settings?: VbaSettings;
	/** What `FileSystemObject.GetStandardStream` opens; absent: error 445. */
	readonly standardStreams?: VbaStandardStreams;
	/** The current instant for Now, Date, Time, Timer and Randomize; absent: the machine clock. */
	readonly clock?: () => Date;
	/**
	 * Extra classes for `CreateObject`, by ProgID (case-insensitive). They come before the
	 * built-in `Scripting.Dictionary`, `VBScript.RegExp` and `Scripting.FileSystemObject`. Any
	 * other ProgID raises 429: there is no COM.
	 */
	readonly objects?: Readonly<Record<string, VbaObjectFactory>>;
	/**
	 * The host's own functions for `Declare`d DLL procedures, by library and entry point
	 * (`'kernel32!GetTickCount'`; case and `.dll` do not matter, and an `Alias` is the entry
	 * point). No DLL is ever loaded: a procedure without a function here raises 445.
	 */
	readonly declares?: Readonly<Record<string, VbaDeclare>>;
	/** `Shell(command, windowStyle)`: starts a program and answers its task ID. Absent: error 445. */
	readonly shell?: (command: string, windowStyle: number) => MaybePromise<number>;
	/** `SendKeys keys, wait`; absent: error 445. */
	readonly sendKeys?: (keys: string, wait: boolean) => MaybePromise<void>;
	/** `AppActivate title, wait`, with the title or a task ID as text; absent: error 445. */
	readonly appActivate?: (title: string, wait: boolean) => MaybePromise<void>;
	/**
	 * Makes the async context of one program. With it a host member may await something and then
	 * call back into the program; absent, such a member uses `program.reentry()`.
	 */
	readonly asyncContext?: () => VbaAsyncContext;
	/** `GetObject(path, class)`; absent: error 429. */
	readonly getObject?: (path: string, progId: string) => MaybePromise<VbaObject>;
}

/**
 * What `GetSetting`, `SaveSetting`, `DeleteSetting` and `GetAllSettings` keep: a table of the
 * host's own, never the registry. `memorySettings()` makes one in memory. Names compare without
 * case. An implementation bounds what a program may store.
 */
export interface VbaSettings {
	/** A setting's text; undefined when it was never saved. */
	get(app: string, section: string, key: string): MaybePromise<string | undefined>;
	set(app: string, section: string, key: string, value: string): MaybePromise<void>;
	/** Deletes a key, a whole section or a whole application; false when there was nothing. */
	remove(app: string, section?: string, key?: string): MaybePromise<boolean>;
	/** The keys and values of a section, in the order they were saved. */
	list(app: string, section: string): MaybePromise<readonly (readonly [string, string])[]>;
}

/** The sandbox: no capability at all. */
export const SANDBOX_PLATFORM: VbaPlatform = Object.freeze({ name: 'sandbox' });
