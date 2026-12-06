// Scripting.TextStream over the platform's file system: a file opened by OpenTextFile,
// CreateTextFile or File.OpenAsTextStream, for reading or for writing, in ANSI or UTF-16. It is an
// open file of the session's table (no number), so it is written back with the others and Kill or
// Name see it open. Behaviour captured from Excel (the file_fso_text case).
import { VbaRuntimeError } from '../errors';
import { decodeAnsi, encodeAnsi, type OpenFile } from '../files/table';
import { hostClass } from '../host-class';
import type { MaybePromise, VbaObject } from '../host';
import { checkStringLength } from '../limits';
import type { VbaFilePath } from '../platform';
import type { VbaSession } from '../session';
import { toLng, toStr } from '../coerce';
import { EMPTY, vBool, vLng, vStr, given, type Value } from '../value';
import { andThen } from '../files/table';

/** `IOMode`: ForReading 1, ForWriting 2, ForAppending 8. */
export type IoMode = 1 | 2 | 8;

interface StreamState {
	readonly session: VbaSession;
	file: OpenFile | null;
	readonly unicode: boolean;
	readonly reading: boolean;
	/** The decoded text of a stream opened for reading, and the next character. */
	text: string;
	at: number;
	line: number;
	column: number;
}

/** Moves Line and Column over `text`, read or written. */
function advance(st: StreamState, text: string): void {
	for (const ch of text) {
		if (ch === '\n') {
			st.line++;
			st.column = 1;
		} else st.column++;
	}
}

function open(st: StreamState): OpenFile {
	if (!st.file) throw new VbaRuntimeError(91);
	return st.file;
}

function reader(st: StreamState): OpenFile {
	const f = open(st);
	if (!st.reading) throw new VbaRuntimeError(54);
	return f;
}

/** Takes `n` characters; error 62 at the end of the stream. */
function take(st: StreamState, n: number): string {
	reader(st);
	if (st.at >= st.text.length) throw new VbaRuntimeError(62);
	checkStringLength(Math.min(n, st.text.length - st.at), st.session.limits);
	const out = st.text.slice(st.at, st.at + n);
	st.at += out.length;
	advance(st, out);
	return out;
}

/** The text up to the next line end, which is consumed (LF or CR LF). */
function takeLine(st: StreamState): string {
	reader(st);
	if (st.at >= st.text.length) throw new VbaRuntimeError(62);
	let end = st.text.indexOf('\n', st.at);
	if (end < 0) end = st.text.length;
	checkStringLength(end - st.at, st.session.limits);
	const line = st.text.slice(st.at, end);
	advance(st, st.text.slice(st.at, Math.min(end + 1, st.text.length)));
	st.at = Math.min(end + 1, st.text.length);
	return line.endsWith('\r') ? line.slice(0, -1) : line;
}

function write(st: StreamState, text: string): void {
	const f = open(st);
	if (st.reading) throw new VbaRuntimeError(54);
	checkStringLength(text.length, st.session.limits);
	f.writeBytes(st.unicode ? utf16(text) : encodeAnsi(text));
	advance(st, text);
}

function utf16(text: string): Uint8Array {
	const out = new Uint8Array(text.length * 2);
	for (let i = 0; i < text.length; i++) {
		const c = text.charCodeAt(i);
		out[2 * i] = c & 0xff;
		out[2 * i + 1] = c >> 8;
	}
	return out;
}

function fromUtf16(bytes: Uint8Array): string {
	let start = bytes[0] === 0xff && bytes[1] === 0xfe ? 2 : 0;
	let out = '';
	for (; start + 1 < bytes.length; start += 2)
		out += String.fromCharCode((bytes[start] as number) | ((bytes[start + 1] as number) << 8));
	return out;
}

const str = (st: StreamState, v: Value | undefined): string =>
	v === undefined || !given(v) ? '' : toStr(v, st.session);
const count = (st: StreamState, v: Value | undefined): number => {
	const n = v === undefined ? 0 : toLng(v, st.session);
	if (n < 0) throw new VbaRuntimeError(5);
	return n;
};

const makeStream = hostClass<StreamState>({
	name: 'TextStream',
	members: {
		Line: { get: (st) => (open(st), vLng(st.line)) },
		Column: { get: (st) => (open(st), vLng(st.column)) },
		AtEndOfStream: { get: (st) => (reader(st), vBool(st.at >= st.text.length)) },
		AtEndOfLine: {
			get: (st) => {
				reader(st);
				const c = st.text[st.at];
				return vBool(c === undefined || c === '\r' || c === '\n');
			},
		},
		Read: { params: ['Characters'], required: 1, get: (st, [n]) => vStr(take(st, count(st, n))) },
		ReadLine: { params: [], get: (st) => vStr(takeLine(st)) },
		ReadAll: { params: [], get: (st) => vStr(take(st, st.text.length)) },
		Skip: {
			params: ['Characters'],
			required: 1,
			call: (st, [n]) => (take(st, count(st, n)), EMPTY),
		},
		SkipLine: { params: [], call: (st) => (takeLine(st), EMPTY) },
		Write: { params: ['Text'], required: 1, call: (st, [t]) => (write(st, str(st, t)), EMPTY) },
		WriteLine: { params: ['Text'], call: (st, [t]) => (write(st, `${str(st, t)}\r\n`), EMPTY) },
		WriteBlankLines: {
			params: ['Lines'],
			required: 1,
			call: (st, [n]) => (write(st, '\r\n'.repeat(count(st, n))), EMPTY),
		},
		Close: {
			params: [],
			call: (st): MaybePromise<Value> => {
				const f = st.file;
				st.file = null;
				return f ? andThen(st.session.files.closeStream(f), () => EMPTY) : EMPTY;
			},
		},
	},
});

/** Runs `work`, turning error 75 into 70 (Permission denied), as the Scripting objects report it. */
export function permissionDenied<T>(work: () => MaybePromise<T>): MaybePromise<T> {
	const map = (e: unknown): never => {
		throw e instanceof VbaRuntimeError && e.number === 75 ? new VbaRuntimeError(70) : e;
	};
	try {
		const r = work();
		return r instanceof Promise ? r.catch(map) : r;
	} catch (e) {
		return map(e);
	}
}

/**
 * Opens `path` as a TextStream. `format`: 0 ANSI, -1 Unicode (UTF-16 LE; a new file starts with
 * its byte order mark), -2 the system default (ANSI). Error 53 when reading a missing file that
 * `create` does not allow to be made, 5 for a bad mode, 70 when the file is open for writing.
 */
export function openTextStream(
	s: VbaSession,
	path: VbaFilePath,
	mode: IoMode,
	create: boolean,
	format: number,
): MaybePromise<VbaObject> {
	const t = s.files;
	const unicode = format === -1;
	const fs = t.fs('OpenTextFile');
	return andThen(fs.stat(path), (stat) => {
		if (stat?.kind === 'directory') throw new VbaRuntimeError(70);
		if (!stat && (mode === 1 || !create)) throw new VbaRuntimeError(53);
		const fileMode = mode === 1 ? 'Input' : mode === 2 ? 'Output' : 'Append';
		const loaded = permissionDenied(() => t.load(path, fileMode, null, null, 0, 70));
		return andThen(loaded, (file) => {
			t.streams.add(file);
			const st: StreamState = {
				session: s,
				file,
				unicode,
				reading: mode === 1,
				text: mode === 1 ? (unicode ? fromUtf16(file.content()) : decodeAnsi(file.content())) : '',
				at: 0,
				line: 1,
				column: 1,
			};
			if (unicode && mode !== 1 && file.size === 0) file.writeBytes(new Uint8Array([0xff, 0xfe]));
			return makeStream(st);
		});
	});
}
