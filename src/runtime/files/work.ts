// One file operation's view of the platform. An operation takes it when it starts and makes every
// platform call through it, so the operation cannot outlive the run that started it: each call
// first checks that the run has not ended (a run stopped by its time limit, a cancelled run, a
// disposed program) and asks the run's meter whether it may go on. Folder listings are sorted as
// Windows lists them and never show a name a platform must not receive.
import { VbaAbort, notSupported, raise } from '../errors';
import type { MaybePromise } from '../host';
import type {
	VbaDirEntry,
	VbaFileAttributes,
	VbaFilePath,
	VbaFileStat,
	VbaFileSystem,
} from '../platform';
import { isValidName } from './paths';

/** Applies `f` now, or when `x` settles (not named `then`: a module exporting `then` is a thenable). */
export function andThen<T, R>(
	x: MaybePromise<T>,
	f: (value: T) => MaybePromise<R>,
): MaybePromise<R> {
	return x instanceof Promise ? x.then(f) : f(x);
}

/** Compares names without case, as Windows sorts them. */
export function byName(a: string, b: string): number {
	const x = a.toUpperCase();
	const y = b.toUpperCase();
	return x < y ? -1 : x > y ? 1 : 0;
}

/** The run file work belongs to; ended when that run ends or its program is disposed. */
export interface WorkScope {
	ended: boolean;
}

/** Throws when the run of `scope` has ended, is out of time or is cancelled. */
export function checkScope(scope: WorkScope, poll: (() => void) | undefined): void {
	if (scope.ended)
		throw new VbaAbort('cancel', 'The run that started this file operation has ended');
	poll?.();
}

export class FileWork {
	constructor(
		readonly fs: VbaFileSystem,
		private readonly scope: WorkScope,
		/** Throws the run's abort when it is out of time or cancelled (absent: never). */
		private readonly poll: (() => void) | undefined,
	) {}

	get writable(): boolean {
		return this.fs.writable;
	}

	/** This view for a change: `denied` when the file system is read-only. */
	changing(denied: number): this {
		if (!this.fs.writable) raise(denied);
		return this;
	}

	/** Stops when the run has ended, is out of time or is cancelled. */
	check(): void {
		checkScope(this.scope, this.poll);
	}

	stat(path: VbaFilePath): MaybePromise<VbaFileStat | null> {
		this.check();
		return this.fs.stat(path);
	}

	/** A folder's entries with valid names, sorted by name without case. */
	list(path: VbaFilePath): MaybePromise<VbaDirEntry[]> {
		this.check();
		return andThen(this.fs.list(path), (entries) =>
			entries.filter((e) => isValidName(e.name)).sort((a, b) => byName(a.name, b.name)),
		);
	}

	read(path: VbaFilePath): MaybePromise<Uint8Array> {
		this.check();
		return this.fs.read(path);
	}

	write(path: VbaFilePath, data: Uint8Array): MaybePromise<void> {
		this.check();
		return this.fs.write(path, data);
	}

	remove(path: VbaFilePath): MaybePromise<void> {
		this.check();
		return this.fs.remove(path);
	}

	makeDirectory(path: VbaFilePath): MaybePromise<void> {
		this.check();
		return this.fs.makeDirectory(path);
	}

	removeDirectory(path: VbaFilePath): MaybePromise<void> {
		this.check();
		return this.fs.removeDirectory(path);
	}

	rename(from: VbaFilePath, to: VbaFilePath): MaybePromise<void> {
		this.check();
		return this.fs.rename(from, to);
	}

	/**
	 * Sets the flags; `missing` (VBA 75) when the platform cannot, 445 before anything changes for
	 * the system flag on a platform that does not say it keeps it.
	 */
	setAttributes(
		path: VbaFilePath,
		attributes: VbaFileAttributes,
		missing: number,
	): MaybePromise<void> {
		this.check();
		if (!this.fs.setAttributes) return raise(missing);
		if (attributes.system && !this.fs.keepsSystemFlag)
			return notSupported('The system file attribute');
		return this.fs.setAttributes(path, attributes);
	}

	/** The file at `path`, else `missing` (53 File not found); a folder is not a file. */
	needFile(path: VbaFilePath, missing = 53): MaybePromise<VbaFileStat> {
		return andThen(this.stat(path), (st) => (st?.kind === 'file' ? st : raise(missing)));
	}

	/** Raises the error of a file that is not there: 76 without its folder, else 53. */
	lacking(path: VbaFilePath): MaybePromise<never> {
		return andThen(this.needFolder(path.slice(0, -1)), () => raise(53));
	}

	/** The folder at `path` (the root always is), else `missing` (76 Path not found). */
	needFolder(path: VbaFilePath, missing = 76): MaybePromise<void> {
		if (path.length === 0) return undefined;
		return andThen(this.stat(path), (st) => {
			if (st?.kind !== 'directory') raise(missing);
		});
	}

	/** Runs `f` over `items` one after another, waiting on each and checking between them. */
	each<T>(items: readonly T[], f: (item: T) => MaybePromise<void>): MaybePromise<void> {
		const next = (i: number): MaybePromise<void> => {
			if (i >= items.length) return undefined;
			this.check();
			return andThen(f(items[i] as T), () => next(i + 1));
		};
		return next(0);
	}
}
