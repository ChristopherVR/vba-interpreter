// The interpreter runs synchronously until a host answers with a Promise; from that point the
// enclosing evaluation continues asynchronously. These helpers keep that switch cheap: callers test
// `isPromise` and take the slower path only when one appears.
import type { Value } from '../runtime/index';

export type MaybePromise<T> = T | Promise<T>;

/** A Value, or the Promise of one. */
export type MaybeValue = MaybePromise<Value>;

export const isPromise = <T>(x: MaybePromise<T>): x is Promise<T> => x instanceof Promise;

/**
 * Applies `f` to a value now, or when its Promise settles. Not named `then`: a module exporting
 * `then` is a thenable namespace, which dynamic `import()` would call.
 */
export function andThen<T, R>(
	x: MaybePromise<T>,
	f: (value: T) => MaybePromise<R>,
): MaybePromise<R> {
	return x instanceof Promise ? x.then(f) : f(x);
}

/** Evaluates a list of thunks in order, staying synchronous until one returns a Promise. */
export function all<T>(thunks: readonly (() => MaybePromise<T>)[]): MaybePromise<T[]> {
	const out: T[] = [];
	for (let i = 0; i < thunks.length; i++) {
		const r = (thunks[i] as () => MaybePromise<T>)();
		if (r instanceof Promise) return finishAll(thunks, out, i, r);
		out.push(r);
	}
	return out;
}

async function finishAll<T>(
	thunks: readonly (() => MaybePromise<T>)[],
	out: T[],
	at: number,
	pending: Promise<T>,
): Promise<T[]> {
	out.push(await pending);
	for (let i = at + 1; i < thunks.length; i++)
		out.push(await (thunks[i] as () => MaybePromise<T>)());
	return out;
}
