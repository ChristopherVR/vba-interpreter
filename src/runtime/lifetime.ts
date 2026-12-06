// Object lifetime for Class_Terminate ([MS-VBAL] 5.2.4.3.2): VBA runs a class's Terminate when its
// last reference goes. An executor's objects implement `Counted`; the stores that hold references
// (variables, a Collection's items) call `retain` and `release`. An object stored where references
// are not counted (an array element, a UDT field, a host object) is `escape`d and never terminated
// early. `TerminationQueue` holds the objects whose count reached zero until the statement that
// dropped them ends, which is when VBA runs Terminate.
import type { ErrObject } from './err-object';
import { VbaAbort } from './errors';
import type { Value } from './value';

export interface Counted {
	retain(): void;
	release(): void;
	/** The object is now held somewhere references are not counted. */
	escape(): void;
}

const COUNTED = Symbol.for('vba.counted');
const COUNTS_REFERENCES = Symbol.for('vba.countsReferences');

/** Marks an object as reference counted. */
export const counted = <T extends Counted>(o: T): T => {
	(o as unknown as Record<symbol, boolean>)[COUNTED] = true;
	return o;
};

const asCounted = (v: Value): Counted | undefined =>
	v.vt === 9 && v.v !== null && (v.v as unknown as Record<symbol, boolean>)[COUNTED]
		? (v.v as unknown as Counted)
		: undefined;

export function retain(v: Value): void {
	asCounted(v)?.retain();
}

export function release(v: Value): void {
	asCounted(v)?.release();
}

export function escape(v: Value): void {
	asCounted(v)?.escape();
}

/** Marks a store that counts the references it keeps (a Collection): pass it values unescaped. */
export const countsReferences = <T extends object>(o: T): T => {
	(o as Record<symbol, boolean>)[COUNTS_REFERENCES] = true;
	return o;
};

export const isCountingStore = (o: object): boolean =>
	(o as Record<symbol, boolean>)[COUNTS_REFERENCES] === true;

/**
 * Objects waiting for the end of a statement. Each entry records the call depth and the order in
 * which it was queued: a statement of a frame collects what was queued at its depth or deeper since
 * the frame began, so a temporary its caller still holds (a function result, an argument) is not
 * collected by a sibling call.
 */
export class TerminationQueue<T> {
	private items: { readonly o: T; readonly depth: number; readonly seq: number }[] = [];
	private seq = 0;

	get size(): number {
		return this.items.length;
	}

	/** The position the next entry gets: a frame records it when it starts. */
	get mark(): number {
		return this.seq;
	}

	push(o: T, depth: number): void {
		this.items.push({ o, depth, seq: this.seq++ });
	}

	/** Removes and returns what a statement at `depth`, in a frame begun at `since`, collects. */
	take(depth: number, since: number): T[] {
		const due: T[] = [];
		const keep = this.items.filter((t) => {
			const take = t.depth >= depth && t.seq >= since;
			if (take) due.push(t.o);
			return !take;
		});
		if (due.length > 0) this.items = keep;
		return due;
	}
}

/**
 * Runs Class_Terminate (`terminate`) for what `queue` holds for a statement at call depth `depth`
 * in a frame begun at `since`, in order. A Terminate that returns a Promise is waited for before
 * the next one starts. An error leaving a Terminate is dropped and `Err` is restored to what the
 * interrupted code had, except an error `escapes` says ends the run (`End`, a limit, cancel; by
 * default every `VbaAbort`), which is rethrown and leaves the rest queued no more.
 */
export function collectTerminations<T>(
	queue: TerminationQueue<T>,
	depth: number,
	since: number,
	err: ErrObject,
	terminate: (o: T) => unknown,
	escapes: (e: unknown) => boolean = (e) => e instanceof VbaAbort,
): undefined | Promise<void> {
	const due = queue.take(depth, since);
	if (due.length === 0) return undefined;
	const swallow = (restore: () => void, e: unknown): void => {
		if (escapes(e)) throw e;
		restore();
	};
	const next = (i: number): undefined | Promise<void> => {
		for (; i < due.length; i++) {
			const restore = err.save();
			let r: unknown;
			try {
				r = terminate(due[i] as T);
			} catch (e) {
				swallow(restore, e);
				continue;
			}
			if (r instanceof Promise)
				return r.then(
					() => next(i + 1),
					(e: unknown) => {
						swallow(restore, e);
						return next(i + 1);
					},
				);
		}
		return undefined;
	};
	return next(0);
}
