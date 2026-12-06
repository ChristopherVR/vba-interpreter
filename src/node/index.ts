// `vba-interpreter/node`: a platform for Node. Files are a folder the host chooses, which the
// program sees as its drive's root and cannot leave: every path is resolved under it, `..` above it
// is refused, and a link that leads out of it is refused. Writing is off unless asked for, and only
// the environment variables the host lists are visible. No network, no Shell, no COM.
import {
	lstat,
	mkdir,
	readdir,
	readFile,
	realpath,
	rename,
	rm,
	rmdir,
	stat,
	writeFile,
	chmod,
} from 'node:fs/promises';
import { realpathSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import {
	VbaRuntimeError,
	type VbaDirEntry,
	type VbaFileAttributes,
	type VbaFileLimits,
	type VbaFilePath,
	type VbaFileStat,
	type VbaFileSystem,
	type VbaObjectFactory,
	type VbaPlatform,
} from '../runtime/index';

export interface NodeFileSystemOptions {
	/** The folder the program sees as `C:\`. It must exist. */
	readonly root: string;
	/** Allow writing, deleting, renaming and new folders (default false: error 75). */
	readonly write?: boolean;
	/** The drive letter the program sees (default `C`). */
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
}

export interface NodePlatformOptions {
	/** The folder the program's files live in; omitted, file statements raise 445. */
	readonly root?: string;
	/** Allow changes under `root` (default false). */
	readonly write?: boolean;
	/** Environment variables `Environ` may read: a list of names, or `'all'` (default none). */
	readonly env?: readonly string[] | 'all';
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
	/** The clock for Now, Date, Time and Timer (default the machine clock). */
	readonly clock?: () => Date;
	/** Extra `CreateObject` classes by ProgID. */
	readonly objects?: Readonly<Record<string, VbaObjectFactory>>;
}

/** VBA's error for a failed file system call. */
function vbaError(e: unknown): VbaRuntimeError {
	if (e instanceof VbaRuntimeError) return e;
	const code = (e as { code?: string }).code;
	const n =
		code === 'ENOENT'
			? 53
			: code === 'ENOTDIR'
				? 76
				: code === 'EEXIST'
					? 58
					: code === 'EACCES' || code === 'EPERM'
						? 70
						: code === 'ENOSPC' || code === 'EDQUOT'
							? 61
							: code === 'EMFILE' || code === 'ENFILE'
								? 67
								: code === 'ENOTEMPTY' || code === 'EISDIR' || code === 'EBUSY'
									? 75
									: 57;
	return new VbaRuntimeError(n);
}

const fail = (n: number): never => {
	throw new VbaRuntimeError(n);
};

export class NodeFileSystem implements VbaFileSystem {
	readonly writable: boolean;
	readonly drive: string;
	readonly limits: Partial<VbaFileLimits>;
	/** The root with every link resolved: confinement is checked against it. */
	private readonly root: string;
	private readonly caseless = process.platform === 'win32' || process.platform === 'darwin';

	constructor(options: NodeFileSystemOptions) {
		// The native form, as fs.promises.realpath gives (8.3 short names expanded on Windows).
		const real = realpathSync.native(options.root);
		if (!statSync(real).isDirectory())
			throw new Error(`nodeFileSystem: ${options.root} is not a folder`);
		this.root = real;
		this.writable = options.write ?? false;
		this.drive = options.drive ?? 'C';
		this.limits = options.limits ?? {};
	}

	private inside(full: string): boolean {
		const a = this.caseless ? full.toLowerCase() : full;
		const r = this.caseless ? this.root.toLowerCase() : this.root;
		return a === r || a.startsWith(r.endsWith(sep) ? r : r + sep);
	}

	/** The real location of `path`, refused (75) when a link leads out of the root. */
	private async locate(path: VbaFilePath): Promise<string> {
		const full = join(this.root, ...path);
		if (!this.inside(full)) fail(75);
		// The deepest existing part decides where the path really goes.
		for (let n = path.length; n >= 0; n--) {
			const part = join(this.root, ...path.slice(0, n));
			let real: string;
			try {
				real = await realpath(part);
			} catch (e) {
				if (
					(e as { code?: string }).code === 'ENOENT' ||
					(e as { code?: string }).code === 'ENOTDIR'
				)
					continue;
				throw vbaError(e);
			}
			if (!this.inside(real)) fail(75);
			return n === path.length ? real : join(real, ...path.slice(n));
		}
		return fail(75);
	}

	private change(): void {
		if (!this.writable) fail(75);
	}

	async stat(path: VbaFilePath): Promise<VbaFileStat | null> {
		const full = await this.locate(path);
		try {
			const s = await stat(full);
			return {
				kind: s.isDirectory() ? 'directory' : 'file',
				size: s.isDirectory() ? 0 : s.size,
				modified: s.mtime,
				readOnly: (s.mode & 0o200) === 0,
			};
		} catch (e) {
			const code = (e as { code?: string }).code;
			if (code === 'ENOENT' || code === 'ENOTDIR') return null;
			throw vbaError(e);
		}
	}

	async read(path: VbaFilePath): Promise<Uint8Array> {
		try {
			return new Uint8Array(await readFile(await this.locate(path)));
		} catch (e) {
			throw vbaError(e);
		}
	}

	async write(path: VbaFilePath, data: Uint8Array): Promise<void> {
		this.change();
		const full = await this.locate(path);
		try {
			await writeFile(full, data);
		} catch (e) {
			const err = vbaError(e);
			throw err.number === 53 ? new VbaRuntimeError(76) : err;
		}
	}

	async list(path: VbaFilePath): Promise<readonly VbaDirEntry[]> {
		const full = await this.locate(path);
		try {
			const out: VbaDirEntry[] = [];
			for (const entry of await readdir(full, { withFileTypes: true })) {
				// Links are not listed: what they point at may lie outside the root.
				if (!entry.isFile() && !entry.isDirectory()) continue;
				const s = await lstat(join(full, entry.name));
				out.push({
					name: entry.name,
					kind: entry.isDirectory() ? 'directory' : 'file',
					size: entry.isDirectory() ? 0 : s.size,
					modified: s.mtime,
					readOnly: (s.mode & 0o200) === 0,
				});
			}
			return out;
		} catch (e) {
			const err = vbaError(e);
			throw err.number === 53 ? new VbaRuntimeError(76) : err;
		}
	}

	async remove(path: VbaFilePath): Promise<void> {
		this.change();
		const full = await this.locate(path);
		try {
			if ((await lstat(full)).isDirectory()) fail(53);
			await rm(full);
		} catch (e) {
			throw vbaError(e);
		}
	}

	async makeDirectory(path: VbaFilePath): Promise<void> {
		this.change();
		try {
			await mkdir(await this.locate(path));
		} catch (e) {
			const err = vbaError(e);
			throw err.number === 58
				? new VbaRuntimeError(75)
				: err.number === 53
					? new VbaRuntimeError(76)
					: err;
		}
	}

	async removeDirectory(path: VbaFilePath): Promise<void> {
		this.change();
		if (path.length === 0) fail(75);
		try {
			await rmdir(await this.locate(path));
		} catch (e) {
			const err = vbaError(e);
			throw err.number === 53 ? new VbaRuntimeError(76) : err;
		}
	}

	async rename(from: VbaFilePath, to: VbaFilePath): Promise<void> {
		this.change();
		const a = await this.locate(from);
		const b = await this.locate(to);
		try {
			await rename(a, b);
		} catch (e) {
			throw vbaError(e);
		}
	}

	/** Only the read-only flag maps onto the file's mode; hidden and archive are not kept. */
	async setAttributes(path: VbaFilePath, attributes: VbaFileAttributes): Promise<void> {
		this.change();
		const full = await this.locate(path);
		try {
			const s = await stat(full);
			await chmod(full, attributes.readOnly ? s.mode & ~0o222 : s.mode | 0o200);
		} catch (e) {
			throw vbaError(e);
		}
	}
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
				});
	return Object.freeze({
		name: 'node',
		...(files ? { files } : {}),
		...(options.env ? { environ: environFrom(options.env) } : {}),
		...(options.clock ? { clock: options.clock } : {}),
		...(options.objects ? { objects: options.objects } : {}),
	});
}
