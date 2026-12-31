// The files a program has open (`Open ... As #n`), its current folder and its `Dir` listing. One
// table per session. An open file's bytes live here; they are read when the file is opened and
// written back on `Close`, at the end of a run and on `Reset`/`End`, so the statements between are
// synchronous and only opening, closing and folder operations wait on the platform.
import { VbaRuntimeError, notSupported, raise } from '../errors';
import type { WindowsCodePage } from '../locale';
import type { MaybePromise } from '../host';
import {
	DEFAULT_FILE_LIMITS,
	type VbaFileLimits,
	type VbaFilePath,
	type VbaFileSystem,
} from '../platform';
import { BufferBudget, OpenFile, type FileMode } from './open-file';
import { resolvePath, samePath } from './paths';
import { andThen, checkScope, FileWork, type WorkScope } from './work';

export { andThen } from './work';
export { decodeAnsi, encodeAnsi, MODE_NUMBER, OpenFile, type FileMode } from './open-file';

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
	/** The bytes the open files hold, against `maxOpenBytes`. */
	private readonly buffers: BufferBudget;
	private scope: WorkScope = { ended: false };

	constructor(
		private readonly system: VbaFileSystem | undefined,
		/** Throws when the run in progress is out of time or cancelled (the session's meter). */
		private readonly poll?: () => void,
		private readonly ansiCodePage: WindowsCodePage = 1252,
	) {
		this.limits = { ...DEFAULT_FILE_LIMITS, ...system?.limits };
		this.buffers = new BufferBudget(this.limits.maxOpenBytes);
	}

	/** The platform's file system, or error 445 naming the statement when there is none. */
	fs(what: string): VbaFileSystem {
		if (!this.system) return notSupported(what);
		return this.system;
	}

	/**
	 * The platform as one operation uses it: every call checked against the run that started it
	 * (error 445 naming the statement when there is no file system).
	 */
	work(what: string): FileWork {
		return new FileWork(this.fs(what), this.scope, this.poll);
	}

	/** The check {@link work} makes before each platform call, for calls that touch no file. */
	guard(): () => void {
		const { scope, poll } = this;
		return () => checkScope(scope, poll);
	}

	/** {@link work} for a change: `denied` (75, or 70 for the Scripting objects) when read-only. */
	change(what: string, denied: number): FileWork {
		return this.work(what).changing(denied);
	}

	/**
	 * Ends the file work of the run in progress: an executor calls it when a run ends and when
	 * its program is disposed, so an operation still waiting on the platform stops at its next
	 * call instead of going on after the run.
	 */
	endWork(): void {
		this.scope.ended = true;
		this.scope = { ended: false };
	}

	get drive(): string {
		return this.system?.drive ?? 'C';
	}

	/** A path as the program wrote it, from the current folder (or from `base`). */
	resolve(
		text: string,
		wildcards = false,
		base: VbaFilePath = this.cwd,
		clamp = false,
	): VbaFilePath {
		return resolvePath(text, { drive: this.drive, cwd: base, wildcards, clamp });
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
		const fs = this.work('Open');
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
			// The bytes read count against the open files' budget (error 7 past it).
			if (!this.buffers.take(data.length)) raise(7);
			const f = new OpenFile(
				number,
				path,
				req.mode,
				canRead,
				canWrite,
				length,
				data,
				this.limits.maxFileBytes,
				this.buffers,
				this.ansiCodePage,
			);
			if (req.mode === 'Append') f.pos = f.base = f.size;
			return f;
		};
		return andThen(fs.stat(path), (stat) => {
			if (stat?.kind === 'directory') throw new VbaRuntimeError(75);
			if (stat && stat.size > this.limits.maxFileBytes) throw new VbaRuntimeError(7);
			if (stat && this.buffers.used + stat.size > this.buffers.max) raise(7);
			if (!stat && !canWrite) return fs.lacking(path);
			if (req.mode === 'Output' || !stat) {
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
		return this.writeBack(list, true);
	}

	/** Writes every changed open file back, keeping them open (end of a run). */
	flush(): MaybePromise<void> {
		return this.writeBack([...this.files.values(), ...this.streams]);
	}

	/** Closes a TextStream's file. */
	closeStream(f: OpenFile): MaybePromise<void> {
		if (!this.streams.delete(f)) return undefined;
		return this.writeBack([f], true);
	}

	/** `Reset`, `End` and the VBE's Reset: closes every file, streams included. */
	reset(): MaybePromise<void> {
		this.dirRest = null;
		const streams = [...this.streams];
		this.streams.clear();
		return andThen(this.close(null), () => this.writeBack(streams, true));
	}

	/**
	 * Writes the changed files back; `closing` gives their bytes back to the budget too. Not
	 * held to the run's time limit (a run out of time still leaves its files written), only to
	 * the run having ended.
	 */
	private writeBack(list: readonly OpenFile[], closing = false): MaybePromise<void> {
		const dirty = list.filter((f) => f.dirty);
		const done = closing ? () => list.forEach((f) => f.release()) : () => undefined;
		if (dirty.length === 0 || !this.system) return done();
		const w = new FileWork(this.system, this.scope, undefined);
		let written: MaybePromise<void>;
		try {
			written = w.each(dirty, (f) => {
				f.dirty = false;
				return w.write(f.path, f.content());
			});
		} catch (e) {
			done();
			throw e;
		}
		if (!(written instanceof Promise)) return done();
		return written.finally(done);
	}
}
