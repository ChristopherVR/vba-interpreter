// `vba-interpreter/browser`: a platform for a page or a Web Worker. Files live in memory (seeded
// by the page and read back after the run) or in the origin private file system; environment
// variables are the ones the page lists. There is no network capability, no Shell and no COM.
import type {
	VbaDeclare,
	VbaFileSystem,
	VbaObjectFactory,
	VbaPlatform,
	VbaSettings,
	VbaStandardStreams,
} from '../runtime/index';
import { MemoryFileSystem, type MemoryFileSystemOptions } from './memory';

export { MemoryFileSystem, type MemoryFileSystemOptions } from './memory';
export {
	OpfsFileSystem,
	type OpfsDirectoryHandle,
	type OpfsFileHandle,
	type OpfsFileSystemOptions,
} from './opfs';

export interface BrowserPlatformOptions {
	/**
	 * The program's files: a file system (a `MemoryFileSystem`, an `OpfsFileSystem`, your own) or
	 * the options of a new in-memory one. Omitted: no files (file statements raise 445).
	 */
	readonly files?: VbaFileSystem | MemoryFileSystemOptions;
	/** `Environ` variables, by name (case-insensitive). Omitted: none. */
	readonly env?: Readonly<Record<string, string>>;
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

const isFileSystem = (x: VbaFileSystem | MemoryFileSystemOptions): x is VbaFileSystem =>
	typeof (x as VbaFileSystem).stat === 'function';

/** Looks variables up without case, as Windows does. */
export function environFrom(
	env: Readonly<Record<string, string>>,
): (name: string) => string | undefined {
	const table = new Map(Object.entries(env).map(([k, v]) => [k.toUpperCase(), v]));
	return (name) => table.get(name.toUpperCase());
}

/** A browser platform: only what the options grant. */
export function browserPlatform(options: BrowserPlatformOptions = {}): VbaPlatform {
	const files =
		options.files === undefined
			? undefined
			: isFileSystem(options.files)
				? options.files
				: new MemoryFileSystem(options.files);
	return Object.freeze({
		name: 'browser',
		...(files ? { files } : {}),
		...(options.env
			? {
					environ: environFrom(options.env),
					environList: () => Object.entries(options.env ?? {}).map(([k, v]) => `${k}=${v}`),
				}
			: {}),
		...(options.settings ? { settings: options.settings } : {}),
		...(options.standardStreams ? { standardStreams: options.standardStreams } : {}),
		...(options.clock ? { clock: options.clock } : {}),
		...(options.objects ? { objects: options.objects } : {}),
		...(options.declares ? { declares: options.declares } : {}),
	});
}
