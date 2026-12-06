// The files a program has open (`Open ... As #n`), its current folder and its `Dir` listing. One
// table per session. An open file's bytes live here; they are read when the file is opened and
// written back on `Close`, at the end of a run and on `Reset`/`End`, so the statements between are
// synchronous and only opening, closing and folder operations wait on the platform.
import { ansiChar, ansiCode } from '../ansi';
import { VbaRuntimeError, notSupported } from '../errors';
import type { MaybePromise } from '../host';
import {
	DEFAULT_FILE_LIMITS,
	type VbaFileLimits,
	type VbaFilePath,
	type VbaFileSystem,
} from '../platform';
import { resolvePath, samePath } from './paths';

export type FileMode = 'Input' | 'Output' | 'Append' | 'Binary' | 'Random';

/** `FileAttr(n, 1)`: the mode as a number. */
export const MODE_NUMBER: Readonly<Record<FileMode, number>> = {
	Input: 1,
	Output: 2,
	Random: 4,
	Append: 8,
	Binary: 32,
};

/** One open file: its bytes, the position and what the statements on it need to remember. */
export class OpenFile {
	bytes: Uint8Array;
	size: number;
	/** 0-based byte position of the next read or write. */
	pos = 0;
	dirty = false;
	/** The output column, for `Print #` zones and `Tab` (0-based). */
	column = 0;
	/** `Width #n`: 0 is unlimited. */
	width = 0;
	/** The last record read or written (Random), for `Loc`. */
	lastRecord = 0;
	/** The last byte position read or written (1-based), for `Loc` in Binary. */
	lastByte = 0;
	/** Where an Append file was opened: its `Seek` and `Loc` count from there (Excel). */
	base = 0;
	/** The last Get read past the end: `EOF` of a Binary or Random file. */
	pastEnd = false;

	constructor(
		readonly number: number,
		readonly path: VbaFilePath,
		readonly mode: FileMode,
		readonly canRead: boolean,
		readonly canWrite: boolean,
		readonly recordLength: number,
		data: Uint8Array,
		private readonly maxBytes: number,
	) {
		this.bytes = data;
		this.size = data.length;
	}

	/** Sequential files are at the end when nothing is left; Binary and Random after a short Get. */
	get eof(): boolean {
		return this.mode === 'Binary' || this.mode === 'Random' ? this.pastEnd : this.pos >= this.size;
	}

	/** Writes `data` at the position, growing the file (error 61 past the platform's size limit). */
	writeBytes(data: Uint8Array): void {
		if (!this.canWrite) throw new VbaRuntimeError(54);
		const end = this.pos + data.length;
		if (end > this.maxBytes) throw new VbaRuntimeError(61);
		if (end > this.bytes.length) {
			const grown = new Uint8Array(
				Math.min(this.maxBytes, Math.max(end, this.bytes.length * 2, 256)),
			);
			grown.set(this.bytes.subarray(0, this.size));
			this.bytes = grown;
		}
		this.bytes.set(data, this.pos);
		this.pos = end;
		this.size = Math.max(this.size, end);
		this.lastByte = end;
		this.dirty = true;
	}

	/** Reads `n` bytes from the position; error 62 (Input past end of file) when fewer remain. */
	readBytes(n: number): Uint8Array {
		if (!this.canRead) throw new VbaRuntimeError(54);
		if (this.pos + n > this.size) throw new VbaRuntimeError(62);
		const out = this.bytes.slice(this.pos, this.pos + n);
		this.pos += n;
		this.lastByte = this.pos;
		return out;
	}

	/** Writes text as ANSI bytes, keeping the output column. */
	writeText(text: string): void {
		this.writeBytes(encodeAnsi(text));
		const lastBreak = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'));
		this.column = lastBreak >= 0 ? text.length - lastBreak - 1 : this.column + text.length;
	}

	/** The file's content as written. */
	content(): Uint8Array {
		return this.bytes.slice(0, this.size);
	}
}

/** A string as ANSI (Windows-1252) bytes; characters outside it take their best fit or "?". */
export function encodeAnsi(text: string): Uint8Array {
	const out = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) out[i] = ansiCode(text.charCodeAt(i));
	return out;
}

/** ANSI bytes as a string. */
export function decodeAnsi(bytes: Uint8Array): string {
	let out = '';
	for (const b of bytes) out += ansiChar(b);
	return out;
}

/** What `Open` was asked for, after its expressions are evaluated. */
export interface OpenRequest {
	readonly path: string;
	readonly mode: FileMode;
	readonly access: 'Read' | 'Write' | 'ReadWrite' | null;
	readonly number: number;
	readonly recordLength: number | null;
}

export class FileTable {
	/** The current folder (`CurDir`, `ChDir`). */
	cwd: VbaFilePath = [];
	/** The rest of the last `Dir(pattern)` listing; null once `Dir()` has returned its "". */
	dirRest: string[] | null = null;
	private readonly files = new Map<number, OpenFile>();
	/** Files open through objects (TextStream), without a number. */
	readonly streams = new Set<OpenFile>();
	readonly limits: VbaFileLimits;

	constructor(private readonly system: VbaFileSystem | undefined) {
		this.limits = { ...DEFAULT_FILE_LIMITS, ...system?.limits };
	}

	/** The platform's file system, or error 445 naming the statement when there is none. */
	fs(what: string): VbaFileSystem {
		if (!this.system) return notSupported(what);
		return this.system;
	}

	get drive(): string {
		return this.system?.drive ?? 'C';
	}

	resolve(text: string, wildcards = false): VbaFilePath {
		return resolvePath(text, { drive: this.drive, cwd: this.cwd, wildcards });
	}

	/** The open file `n`; error 52 (Bad file name or number) when it is not open. */
	file(n: number): OpenFile {
		const f = this.files.get(n);
		if (!f) throw new VbaRuntimeError(52);
		return f;
	}

	/** The open files that are `path` (Kill, Name and FileCopy refuse them: error 55). */
	opened(path: VbaFilePath): OpenFile[] {
		return [...this.files.values(), ...this.streams].filter((f) => samePath(f.path, path));
	}

	isOpen(path: VbaFilePath): boolean {
		return this.opened(path).length > 0;
	}

	/** `FreeFile([range])`: the lowest free number, 1-255 (range 0) or 256-511 (range 1). */
	freeNumber(range: number): number {
		const [lo, hi] = range === 0 ? [1, 255] : [256, 511];
		for (let n = lo; n <= hi; n++) if (!this.files.has(n)) return n;
		throw new VbaRuntimeError(67);
	}

	/** `Open`: reads the file (or creates it) and records it under its number. */
	open(req: OpenRequest): MaybePromise<void> {
		this.fs('Open');
		// Excel takes 1 to 512, although FreeFile hands out 511 at most.
		if (req.number < 1 || req.number > 512) throw new VbaRuntimeError(52);
		if (this.files.has(req.number)) throw new VbaRuntimeError(55);
		const path = this.resolve(req.path);
		return andThen(this.load(path, req.mode, req.access, req.recordLength, req.number, 55), (f) => {
			this.files.set(req.number, f);
		});
	}

	/**
	 * Reads (or creates) the file at `path` for an open file in `mode`, without recording it: `Open`
	 * records it under its number, a TextStream in {@link streams}. `conflict` is the error for a
	 * file open in a way that excludes this one (55 for Open, 70 for objects).
	 */
	load(
		path: VbaFilePath,
		mode: FileMode,
		access: OpenRequest['access'],
		recordLength: number | null,
		number: number,
		conflict: number,
	): MaybePromise<OpenFile> {
		const fs = this.fs('Open');
		if (this.files.size + this.streams.size >= this.limits.maxOpenFiles)
			throw new VbaRuntimeError(67);
		if (path.length === 0) throw new VbaRuntimeError(75);
		const req = { mode, access };
		const writes = req.mode === 'Output' || req.mode === 'Append';
		const canRead =
			req.mode === 'Input' ||
			((req.mode === 'Binary' || req.mode === 'Random') && req.access !== 'Write');
		const canWrite =
			writes || ((req.mode === 'Binary' || req.mode === 'Random') && req.access !== 'Read');
		// A file may be open more than once only for Input each time, or for Binary or Random each
		// time (Excel, the file_sharing case).
		const kind = (m: FileMode) =>
			m === 'Input' ? 'read' : m === 'Binary' || m === 'Random' ? 'record' : 'write';
		for (const f of this.opened(path))
			if (writes || kind(f.mode) !== kind(req.mode)) throw new VbaRuntimeError(conflict);
		if (canWrite && !fs.writable) throw new VbaRuntimeError(75);
		const length = recordLength ?? (req.mode === 'Random' ? 128 : 0);
		const start = (data: Uint8Array): OpenFile => {
			const f = new OpenFile(
				number,
				path,
				req.mode,
				canRead,
				canWrite,
				length,
				data,
				this.limits.maxFileBytes,
			);
			if (req.mode === 'Append') f.pos = f.base = f.size;
			return f;
		};
		return andThen(fs.stat(path), (stat) => {
			if (stat?.kind === 'directory') throw new VbaRuntimeError(75);
			if (stat && stat.size > this.limits.maxFileBytes) throw new VbaRuntimeError(7);
			if (req.mode === 'Output' || !stat) {
				if (!canWrite) throw new VbaRuntimeError(53);
				if (stat?.readOnly) throw new VbaRuntimeError(75);
				const empty = new Uint8Array(0);
				return andThen(fs.write(path, empty), () => start(empty));
			}
			if (canWrite && stat.readOnly) throw new VbaRuntimeError(75);
			return andThen(fs.read(path), start);
		});
	}

	/** `Close [#n, ...]`: writes back and forgets the files (all of them without numbers). */
	close(numbers: readonly number[] | null): MaybePromise<void> {
		// Closing a number that is not open does nothing.
		const list =
			numbers === null
				? [...this.files.values()]
				: numbers.flatMap((n) => {
						const f = this.files.get(n);
						return f ? [f] : [];
					});
		for (const f of list) this.files.delete(f.number);
		return this.writeBack(list);
	}

	/** Writes every changed open file back, keeping them open (end of a run). */
	flush(): MaybePromise<void> {
		return this.writeBack([...this.files.values(), ...this.streams]);
	}

	/** Closes a TextStream's file. */
	closeStream(f: OpenFile): MaybePromise<void> {
		if (!this.streams.delete(f)) return undefined;
		return this.writeBack([f]);
	}

	/** `Reset`, `End` and the VBE's Reset: closes every file, streams included. */
	reset(): MaybePromise<void> {
		this.dirRest = null;
		const streams = [...this.streams];
		this.streams.clear();
		return andThen(this.close(null), () => this.writeBack(streams));
	}

	private writeBack(list: readonly OpenFile[]): MaybePromise<void> {
		const dirty = list.filter((f) => f.dirty);
		if (dirty.length === 0) return undefined;
		const fs = this.fs('Close');
		const next = (i: number): MaybePromise<void> => {
			const f = dirty[i];
			if (!f) return undefined;
			f.dirty = false;
			return andThen(fs.write(f.path, f.content()), () => next(i + 1));
		};
		return next(0);
	}
}

/** Applies `f` now, or when `x` settles (not named `then`: a module exporting `then` is a thenable). */
export function andThen<T, R>(
	x: MaybePromise<T>,
	f: (value: T) => MaybePromise<R>,
): MaybePromise<R> {
	return x instanceof Promise ? x.then(f) : f(x);
}
