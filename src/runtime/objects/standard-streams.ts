// FileSystemObject.GetStandardStream(standardStreamType [, unicode]): a TextStream for the standard
// input (StdIn, 0), output (StdOut, 1) or error stream (StdErr, 2), in ASCII when `unicode` is
// omitted (Microsoft's scripting reference, "GetStandardStream Method",
// https://learn.microsoft.com/en-us/previous-versions/y6hbz9es(v=vs.85)). The console is the
// platform's `standardStreams`; a stream it does not have raises 445, as Office has no console.
import { VbaRuntimeError, notSupported } from '../errors';
import { decodeAnsi, encodeAnsi } from '../files/open-file';
import type { MaybePromise } from '../host';
import { checkStringLength } from '../limits';
import type { VbaSession } from '../session';
import { vObj, type Value } from '../value';
import { makeStream, type ConsoleEnd, type StreamState } from './text-stream';

/** Each session's standard input: what one TextStream read ahead, the next one goes on from. */
const inputs = new WeakMap<VbaSession, StreamState>();

function newState(session: VbaSession, end: ConsoleEnd, unicode: boolean): StreamState {
	const reading = end.fill !== undefined;
	return {
		session,
		file: null,
		console: end,
		unicode,
		reading,
		text: '',
		at: 0,
		line: 1,
		column: 1,
	};
}

/** Reads on until `n` characters or a line end are waiting, or the platform has no more. */
function reader(
	session: VbaSession,
	read: () => MaybePromise<string>,
): NonNullable<ConsoleEnd['fill']> {
	let ended = false;
	return (st, n) => {
		const check = session.files.guard();
		/** Where the search for a line end goes on. */
		let from = st.at;
		const enough = (): boolean => {
			if (ended) return true;
			if (n !== 'line') return st.text.length - st.at >= n;
			if (st.text.indexOf('\n', from) >= 0) return true;
			from = st.text.length;
			return false;
		};
		const add = (piece: string): void => {
			check();
			if (piece === '') ended = true;
			checkStringLength(st.text.length + piece.length, session.limits);
			st.text += piece;
		};
		const more = (): MaybePromise<void> => {
			while (!enough()) {
				// Text already read is dropped before more comes in.
				if (st.at > 0) {
					from -= st.at;
					st.text = st.text.slice(st.at);
					st.at = 0;
				}
				check();
				const piece = read();
				if (piece instanceof Promise)
					return piece.then((text) => {
						add(text);
						return more();
					});
				add(piece);
			}
			return undefined;
		};
		return more();
	};
}

export function standardStream(session: VbaSession, type: number, unicode: boolean): Value {
	const streams = session.platform.standardStreams;
	if (type === 0) {
		const read = streams?.stdin;
		if (!read) return notSupported('FileSystemObject.GetStandardStream(StdIn)');
		let st = inputs.get(session);
		if (!st) {
			st = newState(session, { fill: reader(session, () => read.call(streams)) }, unicode);
			inputs.set(session, st);
		}
		return vObj(makeStream(st));
	}
	if (type !== 1 && type !== 2) throw new VbaRuntimeError(5);
	const sink = type === 1 ? streams?.stdout : streams?.stderr;
	if (!sink)
		return notSupported(`FileSystemObject.GetStandardStream(${type === 1 ? 'StdOut' : 'StdErr'})`);
	const page = session.locale.ansiCodePage;
	const write = (text: string): MaybePromise<void> =>
		// Without `unicode`, what the ANSI code page has no character for is lost, as in a file.
		sink.call(streams, unicode ? text : decodeAnsi(encodeAnsi(text, page, session), page, session));
	return vObj(makeStream(newState(session, { write }, unicode)));
}
