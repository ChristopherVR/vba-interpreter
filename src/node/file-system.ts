// A folder on disk as a program's drive. Every path is walked name by name under the root with
// lstat: a link (a symbolic link or a junction, dangling or not) or a special file (a FIFO, a
// device, a socket) anywhere on the way makes the path unusable, so nothing a program does is
// ever followed out of the root, and new files are created without following a link where the
// system allows it (O_NOFOLLOW). Writes are off unless asked for, and what a program may add to
// the folder (bytes and entries) is bounded.
import { constants, realpathSync, statSync, type BigIntStats } from 'node:fs';
import {
	chmod,
	lstat,
	mkdir,
	readdir,
	readFile,
	rename,
	rm,
	rmdir,
	writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
import {
	VbaRuntimeError,
	raise,
	type VbaDirEntry,
	type VbaFileAttributes,
	type VbaFileLimits,
	type VbaFilePath,
	type VbaFileStat,
	type VbaFileSystem,
} from '../runtime/index';

export interface NodeFileSystemOptions {
	/** The folder the program sees as `C:\`. It must exist. */
	readonly root: string;
	/** Allow writing, deleting, renaming and new folders (default false: error 75). */
	readonly write?: boolean;
	/** The drive letter the program sees (default `C`). */
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
	/**
	 * How many bytes the program may add to the folder (default 256 MiB): a file rewritten counts
	 * only what it grew by, a file deleted gives back what it held. Past it, error 61.
	 */
	readonly maxTotalBytes?: number;
	/** How many files and folders the program may have added at once (default 10 000); error 61. */
	readonly maxEntries?: number;
}

/** VBA's error for a failed file system call. */
function vbaError(e: unknown): VbaRuntimeError {
	if (e instanceof VbaRuntimeError) return e;
	const code = (e as { code?: string }).code ?? '';
	const n =
		{
			ENOENT: 53,
			ENOTDIR: 76,
			EEXIST: 58,
			EACCES: 70,
			EPERM: 70,
			ENOSPC: 61,
			EDQUOT: 61,
			EMFILE: 67,
			ENFILE: 67,
			ENOTEMPTY: 75,
			EISDIR: 75,
			EBUSY: 75,
			ELOOP: 75,
		}[code] ?? 57;
	return new VbaRuntimeError(n);
}

/** Runs a call, turning Node's error into VBA's; `remap` changes some numbers (53 to 76...). */
async function call<T>(work: () => Promise<T>, remap: Record<number, number> = {}): Promise<T> {
	try {
		return await work();
	} catch (e) {
		const err = vbaError(e);
		const n = remap[err.number];
		throw n === undefined ? err : new VbaRuntimeError(n);
	}
}

const missing = (code: string | undefined): boolean => code === 'ENOENT' || code === 'ENOTDIR';

/** Creates or truncates a file, never through a link where the system can refuse one. */
const WRITE_FLAGS =
	constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0);

/** Where a path leads: its full name and what is there. */
interface Located {
	readonly full: string;
	/** What is there (null: nothing, or a part of the way is not a folder). */
	readonly stat: BigIntStats | null;
	/** A link or special file is on the way or at the end: the path is not usable. */
	readonly blocked: boolean;
}

export class NodeFileSystem implements VbaFileSystem {
	readonly writable: boolean;
	readonly drive: string;
	readonly limits: Partial<VbaFileLimits>;
	/** The root with every link resolved (8.3 short names expanded on Windows). */
	private readonly root: string;
	private readonly maxTotalBytes: number;
	private readonly maxEntries: number;
	private written = 0;
	private created = 0;

	constructor(options: NodeFileSystemOptions) {
		const real = realpathSync.native(options.root);
		if (!statSync(real).isDirectory())
			throw new Error(`nodeFileSystem: ${options.root} is not a folder`);
		this.root = real;
		this.writable = options.write ?? false;
		this.drive = options.drive ?? 'C';
		this.limits = options.limits ?? {};
		this.maxTotalBytes = options.maxTotalBytes ?? 256 * 1024 * 1024;
		this.maxEntries = options.maxEntries ?? 10_000;
	}

	/** Starts counting added bytes and entries from zero again (a host reusing it per run). */
	resetUsage(): void {
		this.written = 0;
		this.created = 0;
	}

	/** Walks `path` under the root, name by name, without following anything. */
	private async locate(path: VbaFilePath): Promise<Located> {
		let full = this.root;
		let st = await call(() => lstat(full, { bigint: true }));
		for (let i = 0; i < path.length; i++) {
			if (!st.isDirectory())
				return { full: join(full, ...path.slice(i)), stat: null, blocked: false };
			full = join(full, path[i] as string);
			try {
				st = await lstat(full, { bigint: true });
			} catch (e) {
				if (!missing((e as { code?: string }).code)) throw vbaError(e);
				return { full: join(full, ...path.slice(i + 1)), stat: null, blocked: false };
			}
			if (!st.isFile() && !st.isDirectory()) return { full, stat: null, blocked: true };
		}
		return { full, stat: st, blocked: false };
	}

	/** A usable path for a change: 75 behind a link or on a read-only file system. */
	private async target(path: VbaFilePath): Promise<Located> {
		if (!this.writable) raise(75);
		const at = await this.locate(path);
		if (at.blocked) raise(75);
		return at;
	}

	/**
	 * Counts what a change adds to the folder against the budgets (61 past them); what it takes
	 * away is given back, though never below zero, so deleting what was there before the program
	 * ran earns it nothing.
	 */
	private spend(bytes: number, entries: number): void {
		if (
			(bytes > 0 && this.written + bytes > this.maxTotalBytes) ||
			(entries > 0 && this.created + entries > this.maxEntries)
		)
			raise(61);
		this.written = Math.max(0, this.written + bytes);
		this.created = Math.max(0, this.created + entries);
	}

	async stat(path: VbaFilePath): Promise<VbaFileStat | null> {
		const { stat: s } = await this.locate(path);
		if (!s) return null;
		const dir = s.isDirectory();
		return {
			kind: dir ? 'directory' : 'file',
			size: dir ? 0 : Number(s.size),
			modified: s.mtime,
			readOnly: (Number(s.mode) & 0o200) === 0,
			id: `${s.dev}:${s.ino}`,
		};
	}

	async read(path: VbaFilePath): Promise<Uint8Array> {
		const at = await this.locate(path);
		if (!at.stat) raise(53);
		if (!at.stat?.isFile()) raise(75);
		return new Uint8Array(await call(() => readFile(at.full)));
	}

	async write(path: VbaFilePath, data: Uint8Array): Promise<void> {
		const at = await this.target(path);
		if (at.stat?.isDirectory()) raise(75);
		this.spend(data.length - Number(at.stat?.size ?? 0), at.stat ? 0 : 1);
		await call(() => writeFile(at.full, data, { flag: WRITE_FLAGS }), { 53: 76 });
	}

	async list(path: VbaFilePath): Promise<readonly VbaDirEntry[]> {
		const at = await this.locate(path);
		if (!at.stat?.isDirectory()) raise(76);
		const out: VbaDirEntry[] = [];
		for (const entry of await call(() => readdir(at.full, { withFileTypes: true }), { 53: 76 })) {
			// Links and special files are not listed: they are not usable.
			if (!entry.isFile() && !entry.isDirectory()) continue;
			const s = await call(() => lstat(join(at.full, entry.name)));
			out.push({
				name: entry.name,
				kind: entry.isDirectory() ? 'directory' : 'file',
				size: entry.isDirectory() ? 0 : s.size,
				modified: s.mtime,
				readOnly: (s.mode & 0o200) === 0,
			});
		}
		return out;
	}

	async remove(path: VbaFilePath): Promise<void> {
		const at = await this.target(path);
		if (!at.stat?.isFile()) raise(53);
		await call(() => rm(at.full));
		this.spend(-Number(at.stat?.size ?? 0), -1);
	}

	async makeDirectory(path: VbaFilePath): Promise<void> {
		const at = await this.target(path);
		if (at.stat) raise(75);
		this.spend(0, 1);
		await call(() => mkdir(at.full), { 58: 75, 53: 76 });
	}

	async removeDirectory(path: VbaFilePath): Promise<void> {
		if (path.length === 0) raise(75);
		const at = await this.target(path);
		if (!at.stat?.isDirectory()) raise(76);
		await call(() => rmdir(at.full), { 53: 76 });
		this.spend(0, -1);
	}

	async rename(from: VbaFilePath, to: VbaFilePath): Promise<void> {
		const a = await this.target(from);
		const b = await this.target(to);
		if (!a.stat) raise(53);
		if (b.stat) raise(58);
		await call(() => rename(a.full, b.full));
	}

	/** Only the read-only flag maps onto the file's mode; hidden and archive are not kept. */
	async setAttributes(path: VbaFilePath, attributes: VbaFileAttributes): Promise<void> {
		const at = await this.target(path);
		if (!at.stat) raise(53);
		const mode = Number(at.stat?.mode ?? 0);
		await call(() => chmod(at.full, attributes.readOnly ? mode & ~0o222 : mode | 0o200));
	}
}
