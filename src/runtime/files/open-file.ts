// One open file: its bytes in memory, the position and what the statements on it remember. The
// bytes of every open file of a session come out of one budget (`maxOpenBytes`), so a program
// cannot hold more in open files than the platform allows, however many it opens.
import { ansiChar, ansiCode } from '../ansi';
import { decodeJapanese, eachJapaneseByte, japanesePage } from '../cp932';
import { chargeWork, pollWork, DEFAULT_ENV, type VbaEnv } from '../env';
import { checkStringLength } from '../limits';
import type { WindowsCodePage } from '../locale';
import { raise } from '../errors';
import type { VbaFilePath } from '../platform';

export type FileMode = 'Input' | 'Output' | 'Append' | 'Binary' | 'Random';

/** `FileAttr(n, 1)`: the mode as a number. */
export const MODE_NUMBER: Readonly<Record<FileMode, number>> = {
	Input: 1,
	Output: 2,
	Random: 4,
	Append: 8,
	Binary: 32,
};

/** The bytes all open files of a session may hold. */
export class BufferBudget {
	used = 0;

	constructor(readonly max: number) {}

	/** Takes `n` bytes, or returns false when they would exceed the budget. */
	take(n: number): boolean {
		if (this.used + n > this.max) return false;
		this.used += n;
		return true;
	}

	give(n: number): void {
		this.used = Math.max(0, this.used - n);
	}
}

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

	/** `data` is already counted in `budget`; {@link release} gives it back. */
	constructor(
		readonly number: number,
		readonly path: VbaFilePath,
		readonly mode: FileMode,
		readonly canRead: boolean,
		readonly canWrite: boolean,
		readonly recordLength: number,
		data: Uint8Array,
		private readonly maxBytes: number,
		private readonly budget: BufferBudget,
		readonly ansiCodePage: WindowsCodePage = 1252,
	) {
		this.bytes = data;
		this.size = data.length;
	}

	/** Sequential files are at the end when nothing is left; Binary and Random after a short Get. */
	get eof(): boolean {
		return this.mode === 'Binary' || this.mode === 'Random' ? this.pastEnd : this.pos >= this.size;
	}

	/**
	 * Writes `data` at the position, growing the file: error 61 (Disk full) past the platform's
	 * file size limit or when the open files together would hold more than their budget.
	 */
	writeBytes(data: Uint8Array): void {
		if (!this.canWrite) raise(54);
		const end = this.pos + data.length;
		if (end > this.maxBytes) raise(61);
		if (end > this.bytes.length) this.grow(end);
		this.bytes.set(data, this.pos);
		this.pos = end;
		this.size = Math.max(this.size, end);
		this.lastByte = end;
		this.dirty = true;
	}

	/** Room for `end` bytes: doubled when the budget allows, else exactly what is needed. */
	private grow(end: number): void {
		const have = this.bytes.length;
		let size = Math.min(this.maxBytes, Math.max(end, have * 2, 256));
		if (!this.budget.take(size - have)) {
			size = end;
			if (!this.budget.take(size - have)) raise(61);
		}
		const grown = new Uint8Array(size);
		grown.set(this.bytes.subarray(0, this.size));
		this.bytes = grown;
	}

	/** Gives the file's bytes back to the budget (the file is closed). */
	release(): void {
		this.budget.give(this.bytes.length);
		this.bytes = new Uint8Array(0);
	}

	/** Reads `n` bytes from the position; error 62 (Input past end of file) when fewer remain. */
	readBytes(n: number): Uint8Array {
		if (!this.canRead) raise(54);
		if (this.pos + n > this.size) raise(62);
		const out = this.bytes.slice(this.pos, this.pos + n);
		this.pos += n;
		this.lastByte = this.pos;
		return out;
	}

	/** Writes text as ANSI bytes, keeping the output column. */
	writeText(text: string, env: VbaEnv = DEFAULT_ENV): void {
		this.writeBytes(encodeAnsi(text, this.ansiCodePage, env));
		const lastBreak = Math.max(text.lastIndexOf('\n'), text.lastIndexOf('\r'));
		this.column = lastBreak >= 0 ? text.length - lastBreak - 1 : this.column + text.length;
	}

	/** The file's content as written. */
	content(): Uint8Array {
		return this.bytes.slice(0, this.size);
	}
}

/** A string as ANSI (Windows-1252 by default); characters outside it take their best fit or "?". */
export function encodeAnsi(
	text: string,
	page: WindowsCodePage = 1252,
	env: VbaEnv = DEFAULT_ENV,
): Uint8Array {
	if (page === 932) {
		checkStringLength(text.length, env.limits);
		chargeWork(env, text.length);
		const cp = japanesePage(env);
		let size = text.length;
		for (let i = 0; i < text.length; i++) {
			if (i % 4096 === 0) pollWork(env);
			if (cp.encode[text.charCodeAt(i)]! > 255) size++;
		}
		const bytes = new Uint8Array(size);
		let at = 0;
		eachJapaneseByte(text, cp, env, (b) => {
			bytes[at++] = b;
		});
		return bytes;
	}
	const out = new Uint8Array(text.length);
	for (let i = 0; i < text.length; i++) out[i] = ansiCode(text.charCodeAt(i), page);
	return out;
}

/** ANSI bytes as a string. */
export function decodeAnsi(
	bytes: Uint8Array,
	page: WindowsCodePage = 1252,
	env: VbaEnv = DEFAULT_ENV,
): string {
	if (page === 932) return decodeJapanese(bytes, japanesePage(env), env);
	let out = '';
	for (const b of bytes) out += ansiChar(b, page);
	return out;
}
