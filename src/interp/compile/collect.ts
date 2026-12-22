// Evaluating a list of parts in order: the arguments of a call, the indexes of an element.
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';

export type Part<T> = (f: Frame) => MaybePromise<T>;

/** Runs parts in order; the result is synchronous unless a part returns a Promise. */
export function collect<T>(parts: readonly Part<T>[], f: Frame): MaybePromise<T[]> {
	const out: T[] = [];
	for (let i = 0; i < parts.length; i++) {
		const r = (parts[i] as Part<T>)(f);
		if (r instanceof Promise) return finish(parts, f, out, i, r);
		out[i] = r;
	}
	return out;
}

async function finish<T>(
	parts: readonly Part<T>[],
	f: Frame,
	out: T[],
	at: number,
	pending: Promise<T>,
): Promise<T[]> {
	out[at] = await pending;
	for (let i = at + 1; i < parts.length; i++) out[i] = await (parts[i] as Part<T>)(f);
	return out;
}
