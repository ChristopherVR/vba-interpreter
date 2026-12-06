// The origin private file system (OPFS) as a program's disk: a folder handle the page chooses
// (`await navigator.storage.getDirectory()` or a folder inside it). Everything is asynchronous;
// the runtime only waits on it when a file is opened, closed or listed. Types are declared here
// structurally so the package needs no DOM library.
import {
	VbaRuntimeError,
	type VbaDirEntry,
	type VbaFileLimits,
	type VbaFilePath,
	type VbaFileStat,
	type VbaFileSystem,
} from '../runtime/index';

/** The parts of `FileSystemFileHandle` used here. */
export interface OpfsFileHandle {
	readonly kind: 'file';
	readonly name: string;
	getFile(): Promise<{
		readonly size: number;
		readonly lastModified: number;
		arrayBuffer(): Promise<ArrayBuffer>;
	}>;
	createWritable(): Promise<{
		write(data: Uint8Array<ArrayBuffer>): Promise<void>;
		close(): Promise<void>;
	}>;
}

/** The parts of `FileSystemDirectoryHandle` used here. */
export interface OpfsDirectoryHandle {
	readonly kind: 'directory';
	readonly name: string;
	getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<OpfsDirectoryHandle>;
	getFileHandle(name: string, options?: { create?: boolean }): Promise<OpfsFileHandle>;
	removeEntry(name: string, options?: { recursive?: boolean }): Promise<void>;
	values(): AsyncIterable<OpfsFileHandle | OpfsDirectoryHandle>;
}

export interface OpfsFileSystemOptions {
	/** False makes every change fail with error 75 (default true). */
	readonly writable?: boolean;
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
}

const fail = (n: number): never => {
	throw new VbaRuntimeError(n);
};

/** OPFS names are case-sensitive; a program's are not: find an entry whatever its case. */
async function child(
	dir: OpfsDirectoryHandle,
	name: string,
): Promise<OpfsFileHandle | OpfsDirectoryHandle | null> {
	const lower = name.toLowerCase();
	for await (const entry of dir.values()) if (entry.name.toLowerCase() === lower) return entry;
	return null;
}

export class OpfsFileSystem implements VbaFileSystem {
	readonly writable: boolean;
	readonly drive: string;
	readonly limits: Partial<VbaFileLimits>;

	constructor(
		private readonly root: OpfsDirectoryHandle,
		options: OpfsFileSystemOptions = {},
	) {
		this.writable = options.writable ?? true;
		this.drive = options.drive ?? 'C';
		this.limits = options.limits ?? {};
	}

	private async find(path: VbaFilePath): Promise<OpfsFileHandle | OpfsDirectoryHandle | null> {
		let node: OpfsFileHandle | OpfsDirectoryHandle = this.root;
		for (const name of path) {
			if (node.kind !== 'directory') return null;
			const next = await child(node, name);
			if (!next) return null;
			node = next;
		}
		return node;
	}

	private async folder(path: VbaFilePath): Promise<OpfsDirectoryHandle> {
		const node = await this.find(path);
		return node?.kind === 'directory' ? node : fail(76);
	}

	private change(): void {
		if (!this.writable) fail(75);
	}

	async stat(path: VbaFilePath): Promise<VbaFileStat | null> {
		const node = await this.find(path);
		if (!node) return null;
		if (node.kind === 'directory') return { kind: 'directory', size: 0, modified: new Date(0) };
		const file = await node.getFile();
		return { kind: 'file', size: file.size, modified: new Date(file.lastModified) };
	}

	async read(path: VbaFilePath): Promise<Uint8Array> {
		const node = await this.find(path);
		if (node?.kind !== 'file') return fail(53);
		return new Uint8Array(await (await node.getFile()).arrayBuffer());
	}

	async write(path: VbaFilePath, data: Uint8Array): Promise<void> {
		this.change();
		const dir = await this.folder(path.slice(0, -1));
		const name = path.at(-1) as string;
		const existing = await child(dir, name);
		if (existing?.kind === 'directory') fail(75);
		const handle = existing ?? (await dir.getFileHandle(name, { create: true }));
		const stream = await (handle as OpfsFileHandle).createWritable();
		// A copy: the DOM writes only views of a plain ArrayBuffer.
		await stream.write(new Uint8Array(data));
		await stream.close();
	}

	async list(path: VbaFilePath): Promise<readonly VbaDirEntry[]> {
		const dir = await this.folder(path);
		const out: VbaDirEntry[] = [];
		for await (const entry of dir.values()) {
			if (entry.kind === 'directory')
				out.push({ name: entry.name, kind: 'directory', size: 0, modified: new Date(0) });
			else {
				const file = await entry.getFile();
				out.push({
					name: entry.name,
					kind: 'file',
					size: file.size,
					modified: new Date(file.lastModified),
				});
			}
		}
		return out;
	}

	async remove(path: VbaFilePath): Promise<void> {
		this.change();
		const node = await this.find(path);
		if (node?.kind !== 'file') fail(53);
		await (await this.folder(path.slice(0, -1))).removeEntry((node as OpfsFileHandle).name);
	}

	async makeDirectory(path: VbaFilePath): Promise<void> {
		this.change();
		const dir = await this.folder(path.slice(0, -1));
		if (await child(dir, path.at(-1) as string)) fail(75);
		await dir.getDirectoryHandle(path.at(-1) as string, { create: true });
	}

	async removeDirectory(path: VbaFilePath): Promise<void> {
		this.change();
		const node = await this.find(path);
		if (node?.kind !== 'directory' || path.length === 0) return fail(76);
		for await (const _ of node.values()) fail(75);
		await (await this.folder(path.slice(0, -1))).removeEntry(node.name);
	}

	/** OPFS has no portable move: a file is copied and deleted; a folder cannot be renamed (75). */
	async rename(from: VbaFilePath, to: VbaFilePath): Promise<void> {
		this.change();
		const node = await this.find(from);
		if (!node) fail(53);
		if (await this.find(to)) fail(58);
		if (node?.kind === 'directory') fail(75);
		await this.write(to, await this.read(from));
		await this.remove(from);
	}
}
