// `vba-interpreter/node`: a platform for Node. Files are a folder the host chooses, which the
// program sees as its drive's root and cannot leave: every path is resolved under it, `..` above it
// is refused, and no link or junction is ever followed. Writing is off unless asked for and
// bounded when on, and only the environment variables the host lists are visible. No network, no
// Shell, no COM.
import { AsyncLocalStorage } from 'node:async_hooks';
import type {
	VbaDeclare,
	VbaFileLimits,
	VbaObjectFactory,
	VbaPlatform,
	VbaSettings,
	VbaStandardStreams,
} from '../runtime/index';
import { NodeFileSystem } from './file-system';

export { NodeFileSystem, type NodeFileSystemOptions } from './file-system';

export interface NodePlatformOptions {
	/** The folder the program's files live in; omitted, file statements raise 445. */
	readonly root?: string;
	/** Allow changes under `root` (default false). */
	readonly write?: boolean;
	/** Environment variables `Environ` may read: a list of names, or `'all'` (default none). */
	readonly env?: readonly string[] | 'all';
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
	/**
	 * How many bytes the program may add to the folder (default 256 MiB): a rewrite counts what
	 * the file grew by, a deletion gives back what it held. Past it, error 61.
	 */
	readonly maxTotalBytes?: number;
	/** How many files and folders it may have added at once (default 10 000); past it, 61. */
	readonly maxEntries?: number;
	/** What GetSetting and SaveSetting keep, e.g. `memorySettings()` (default: error 445). */
	readonly settings?: VbaSettings;
	/** The console `GetStandardStream` opens, as functions of your own (default: error 445). */
	readonly standardStreams?: VbaStandardStreams;
	/** The clock for Now, Date, Time and Timer (default the machine clock). */
	readonly clock?: () => Date;
	/** Extra `CreateObject` classes by ProgID. */
	readonly objects?: Readonly<Record<string, VbaObjectFactory>>;
	/** Your own functions for `Declare`d DLL procedures (`'kernel32!GetTickCount'`). */
	readonly declares?: Readonly<Record<string, VbaDeclare>>;
}

/** Reads only the listed variables (names without case on Windows), or all of them. */
export function environFrom(
	allow: readonly string[] | 'all',
): (name: string) => string | undefined {
	const caseless = process.platform === 'win32';
	const allowed =
		allow === 'all' ? null : new Set(allow.map((n) => (caseless ? n.toUpperCase() : n)));
	return (name) => {
		if (allowed && !allowed.has(caseless ? name.toUpperCase() : name)) return undefined;
		if (!caseless) return process.env[name];
		const key = Object.keys(process.env).find((k) => k.toUpperCase() === name.toUpperCase());
		return key === undefined ? undefined : process.env[key];
	};
}

/** The listed variables as `NAME=value`, for `Environ(n)`. */
export function environListFrom(allow: readonly string[] | 'all'): () => readonly string[] {
	const read = environFrom(allow);
	return () =>
		(allow === 'all' ? Object.keys(process.env) : allow).flatMap((name) => {
			const value = read(name);
			return value === undefined ? [] : [`${name}=${value}`];
		});
}

/** A Node platform: only what the options grant. */
export function nodePlatform(options: NodePlatformOptions = {}): VbaPlatform {
	const files =
		options.root === undefined
			? undefined
			: new NodeFileSystem({
					root: options.root,
					...(options.write !== undefined ? { write: options.write } : {}),
					...(options.drive !== undefined ? { drive: options.drive } : {}),
					...(options.limits !== undefined ? { limits: options.limits } : {}),
					...(options.maxTotalBytes !== undefined ? { maxTotalBytes: options.maxTotalBytes } : {}),
					...(options.maxEntries !== undefined ? { maxEntries: options.maxEntries } : {}),
				});
	return Object.freeze({
		name: 'node',
		asyncContext: () => new AsyncLocalStorage<unknown>(),
		...(files ? { files } : {}),
		...(options.env
			? { environ: environFrom(options.env), environList: environListFrom(options.env) }
			: {}),
		...(options.settings ? { settings: options.settings } : {}),
		...(options.standardStreams ? { standardStreams: options.standardStreams } : {}),
		...(options.clock ? { clock: options.clock } : {}),
		...(options.objects ? { objects: options.objects } : {}),
		...(options.declares ? { declares: options.declares } : {}),
	});
}
