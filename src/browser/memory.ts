// A file system held in memory: what a page gives a program instead of a disk, seeded with files
// the page chooses and read back after the run. Names compare without case, as on Windows.
import {
	raise,
	decodeAnsi,
	encodeAnsi,
	resolvePath,
	type WindowsCodePage,
	type VbaDirEntry,
	type VbaFileAttributes,
	type VbaFileLimits,
	type VbaFilePath,
	type VbaFileStat,
	type VbaFileSystem,
} from '../runtime/index';

interface FileNode {
	readonly kind: 'file';
	name: string;
	data: Uint8Array;
	modified: Date;
	readOnly: boolean;
	hidden: boolean;
	system: boolean;
	archive: boolean;
}

interface FolderNode {
	readonly kind: 'directory';
	name: string;
	readonly children: Map<string, Node>;
	modified: Date;
	readOnly: boolean;
	hidden: boolean;
	system: boolean;
}

type Node = FileNode | FolderNode;

export interface MemoryFileSystemOptions {
	/**
	 * Files to start with, by path (`data/in.csv` or `C:\data\in.csv`); text is stored as ANSI
	 * (by default Windows-1252). Their folders are created.
	 */
	readonly files?: Readonly<Record<string, string | Uint8Array>>;
	/** Code page for string seeds and readText. Raw file bytes are independent. */
	readonly ansiCodePage?: WindowsCodePage;
	/** False makes every change fail with error 75 (default true). */
	readonly writable?: boolean;
	/** The drive letter the program sees (default `C`). */
	readonly drive?: string;
	readonly limits?: Partial<VbaFileLimits>;
	/** The most bytes all files together may hold (default 64 MiB); past it, error 61. */
	readonly maxTotalBytes?: number;
	/** The most files and folders (default 10 000); past it, error 61. */
	readonly maxEntries?: number;
	/** The clock for modification times (default the machine clock). */
	readonly now?: () => Date;
}

export class MemoryFileSystem implements VbaFileSystem {
	readonly writable: boolean;
	readonly keepsSystemFlag = true;
	readonly drive: string;
	readonly limits: Partial<VbaFileLimits>;
	private readonly root: FolderNode;
	private readonly ansiCodePage: WindowsCodePage;
	private readonly now: () => Date;
	private readonly maxTotalBytes: number;
	private readonly maxEntries: number;
	private totalBytes = 0;
	private entries = 0;

	constructor(options: MemoryFileSystemOptions = {}) {
		this.writable = options.writable ?? true;
		this.ansiCodePage = options.ansiCodePage ?? 1252;
		this.drive = options.drive ?? 'C';
		this.limits = options.limits ?? {};
		this.now = options.now ?? (() => new Date());
		this.maxTotalBytes = options.maxTotalBytes ?? 64 * 1024 * 1024;
		this.maxEntries = options.maxEntries ?? 10_000;
		this.root = this.folder('');
		for (const [path, content] of Object.entries(options.files ?? {})) {
			const names = this.parse(path);
			for (let i = 1; i < names.length; i++) this.ensureFolder(names.slice(0, i));
			this.put(
				names,
				typeof content === 'string' ? encodeAnsi(content, this.ansiCodePage) : content.slice(),
			);
		}
	}

	/** A path as a program or a page writes it, resolved from the root. */
	parse(path: string): VbaFilePath {
		return resolvePath(path, { drive: this.drive, cwd: [] });
	}

	private folder(name: string): FolderNode {
		return {
			kind: 'directory',
			name,
			children: new Map(),
			modified: this.now(),
			readOnly: false,
			hidden: false,
			system: false,
		};
	}

	private find(path: VbaFilePath): Node | null {
		let node: Node = this.root;
		for (const name of path) {
			if (node.kind !== 'directory') return null;
			const next = node.children.get(name.toLowerCase());
			if (!next) return null;
			node = next;
		}
		return node;
	}

	/** The folder that holds `path`, else error 76 (Path not found). */
	private parent(path: VbaFilePath): FolderNode {
		const p = this.find(path.slice(0, -1));
		return p?.kind === 'directory' ? p : raise(76);
	}

	private ensureFolder(path: VbaFilePath): void {
		const node = this.find(path);
		if (node?.kind === 'directory') return;
		if (node) raise(58);
		this.add(this.parent(path), this.folder(path.at(-1) as string));
	}

	private add(parent: FolderNode, node: Node): void {
		if (this.entries + 1 > this.maxEntries) raise(61);
		this.entries++;
		parent.children.set(node.name.toLowerCase(), node);
		parent.modified = this.now();
	}

	private put(path: VbaFilePath, data: Uint8Array): void {
		const parent = this.parent(path);
		const name = path.at(-1) as string;
		const existing = parent.children.get(name.toLowerCase());
		if (existing?.kind === 'directory') raise(75);
		const before = existing?.kind === 'file' ? existing.data.length : 0;
		if (this.totalBytes - before + data.length > this.maxTotalBytes) raise(61);
		this.totalBytes += data.length - before;
		if (existing?.kind === 'file') {
			existing.data = data;
			existing.modified = this.now();
		} else
			this.add(parent, {
				kind: 'file',
				name,
				data,
				modified: this.now(),
				readOnly: false,
				hidden: false,
				system: false,
				archive: true,
			});
	}

	private change(): void {
		if (!this.writable) raise(75);
	}

	stat(path: VbaFilePath): VbaFileStat | null {
		const node = this.find(path);
		if (!node) return null;
		return {
			kind: node.kind,
			size: node.kind === 'file' ? node.data.length : 0,
			modified: node.modified,
			readOnly: node.readOnly,
			hidden: node.hidden,
			system: node.system,
			...(node.kind === 'file' ? { archive: node.archive } : {}),
		};
	}

	read(path: VbaFilePath): Uint8Array {
		const node = this.find(path);
		if (node?.kind !== 'file') raise(53);
		return (node as FileNode).data.slice();
	}

	write(path: VbaFilePath, data: Uint8Array): void {
		this.change();
		const node = this.find(path);
		if (node?.readOnly) raise(75);
		this.put(path, data.slice());
	}

	list(path: VbaFilePath): readonly VbaDirEntry[] {
		const node = this.find(path);
		if (node?.kind !== 'directory') return raise(76);
		return [...node.children.values()].map((n) => ({
			name: n.name,
			kind: n.kind,
			size: n.kind === 'file' ? n.data.length : 0,
			modified: n.modified,
			readOnly: n.readOnly,
			hidden: n.hidden,
			system: n.system,
			...(n.kind === 'file' ? { archive: n.archive } : {}),
		}));
	}

	remove(path: VbaFilePath): void {
		this.change();
		const node = this.find(path);
		if (node?.kind !== 'file') raise(53);
		this.detach(path);
		this.totalBytes -= (node as FileNode).data.length;
	}

	makeDirectory(path: VbaFilePath): void {
		this.change();
		if (this.find(path)) raise(75);
		this.add(this.parent(path), this.folder(path.at(-1) as string));
	}

	removeDirectory(path: VbaFilePath): void {
		this.change();
		const node = this.find(path);
		if (node?.kind !== 'directory' || path.length === 0) return raise(76);
		if (node.children.size > 0) raise(75);
		this.detach(path);
	}

	rename(from: VbaFilePath, to: VbaFilePath): void {
		this.change();
		const node = this.find(from);
		if (!node) raise(53);
		if (this.find(to)) raise(58);
		const target = this.parent(to);
		// A folder cannot move into itself.
		if (from.every((n, i) => n.toLowerCase() === to[i]?.toLowerCase()) && to.length > from.length)
			raise(75);
		this.detach(from);
		(node as Node).name = to.at(-1) as string;
		target.children.set((node as Node).name.toLowerCase(), node as Node);
		this.entries++;
	}

	setAttributes(path: VbaFilePath, attributes: VbaFileAttributes): void {
		this.change();
		const node = this.find(path);
		if (!node) raise(53);
		(node as Node).readOnly = attributes.readOnly;
		(node as Node).hidden = attributes.hidden;
		(node as Node).system = attributes.system ?? false;
		if (node?.kind === 'file') node.archive = attributes.archive;
	}

	private detach(path: VbaFilePath): void {
		const parent = this.parent(path);
		parent.children.delete((path.at(-1) as string).toLowerCase());
		parent.modified = this.now();
		this.entries--;
	}

	/** Every file, by its path from the root with backslashes (`data\out.txt`). */
	snapshot(): Record<string, Uint8Array> {
		const out: Record<string, Uint8Array> = {};
		const walk = (folder: FolderNode, prefix: string) => {
			for (const n of folder.children.values()) {
				if (n.kind === 'file') out[prefix + n.name] = n.data.slice();
				else walk(n, `${prefix}${n.name}\\`);
			}
		};
		walk(this.root, '');
		return out;
	}

	/** A file's content as text (ANSI), or undefined when there is no such file. */
	readText(path: string): string | undefined {
		const node = this.find(this.parse(path));
		if (node?.kind !== 'file') return undefined;
		return decodeAnsi(node.data, this.ansiCodePage);
	}
}
