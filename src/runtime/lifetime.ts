// Object lifetime for Class_Terminate ([MS-VBAL] 5.2.4.3.2): VBA runs a class's Terminate when its
// last reference goes. An executor's objects implement `Counted`; the stores that hold references
// (variables, a Collection's items) call `retain` and `release`. An array or a record is counted
// too, by the places that hold it, and holds what is in it only while one does (holder.ts), so
// `retain` and `release` take any value. An object given to a host or to JavaScript, which count
// nothing, is `escape`d and never terminated. `TerminationQueue` holds the objects whose count
// reached zero until the statement that dropped them ends, which is when VBA runs Terminate: an
// object only a temporary array holds waits there, as a function's object result does.
import type { ErrObject } from './err-object';
import { DEFAULT_ENV, WORK_REPORT_MIN, type VbaEnv } from './env';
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

const asCounted = (v: Value): Counted | undefined => {
	if (v.vt === 8192 || v.vt === 36) return v.v;
	return v.vt === 9 && v.v !== null && (v.v as unknown as Record<symbol, boolean>)[COUNTED]
		? (v.v as unknown as Counted)
		: undefined;
};

/** Whether a value is an object, an array or a record: only those are counted. */
export const isHeld = (v: Value): boolean => v.vt === 9 || v.vt === 8192 || v.vt === 36;

/** A place now holds `v`: an object, or an array or record with all that is in it. */
export function retain(v: Value): void {
	asCounted(v)?.retain();
}

/** A place that held `v` (it called `retain`) no longer does. */
export function release(v: Value): void {
	asCounted(v)?.release();
}

/** `v` goes where references are not counted: no object in it is ever terminated. */
export function escape(v: Value): void {
	asCounted(v)?.escape();
}

/** What is left to do of an operation that reached a container: its values and the operation. */
interface Walk {
	readonly slots: readonly Value[];
	next: number;
	/** The values of a store that is no array: `slots` is then empty. */
	readonly items: Iterator<Value> | undefined;
	readonly apply: (v: Value) => void;
}

/**
 * The containers being walked, innermost last. An array in an array in a Collection... may be
 * nested deeper than the JavaScript stack goes, so a container reached while another is walked is
 * pushed here and walked next, in the order recursive calls would take. Empty between operations.
 */
const walks: Walk[] = [];

/**
 * Applies `apply` (`retain`, `release` or `escape`) to the objects, arrays and records among
 * `values`, in order, each with what is in it before the next. `from` skips the start of a list.
 */
export function walk(values: Iterable<Value>, apply: (v: Value) => void, from = 0): void {
	const slots = Array.isArray(values) ? (values as readonly Value[]) : undefined;
	if (slots?.length === 0) return;
	const items = slots ? undefined : values[Symbol.iterator]();
	walks.push({ slots: slots ?? [], next: from, items, apply });
	if (walks.length > 1) return;
	try {
		for (let top = walks[0]; top; top = walks.at(-1)) if (step(top)) walks.pop();
	} finally {
		walks.length = 0;
	}
}

/** Goes on with a container until another is pushed over it (false) or it is done (true). */
function step(top: Walk): boolean {
	const { slots, items, apply } = top;
	const depth = walks.length;
	if (items) {
		for (;;) {
			const r = items.next();
			if (r.done) return true;
			apply(r.value);
			if (walks.length > depth) return false;
		}
	}
	for (let i = top.next; i < slots.length; i++) {
		const v = slots[i] as Value;
		if (!isHeld(v)) continue;
		apply(v);
		if (walks.length > depth) {
			top.next = i + 1;
			return false;
		}
	}
	return true;
}

/** Marks a store that counts the references it keeps (a Collection): pass it values unescaped. */
export const countsReferences = <T extends object>(o: T): T => {
	(o as Record<symbol, boolean>)[COUNTS_REFERENCES] = true;
	return o;
};

export const isCountingStore = (o: object): boolean =>
	(o as Record<symbol, boolean>)[COUNTS_REFERENCES] === true;

/** So many objects are looked through one by one. */
const UNMAPPED = 8;

/** An object that waits, whether a later entry has replaced this one, and its place in line. */
interface Entry<T> {
	readonly o: T;
	readonly depth: number;
	readonly seq: number;
	rank: number;
	order: number;
	moved: boolean;
}

/**
 * Objects waiting for the end of a statement. Each entry records the call depth and the order in
 * which it was queued: a statement of a frame collects what was queued at its depth or deeper since
 * the frame began, so a temporary its caller still holds (a function result, an argument) is not
 * collected by a sibling call.
 */
export class TerminationQueue<T> {
	private items: Entry<T>[] = [];
	/** The entry of each object: one released again keeps its place among the others. */
	private entries: Map<unknown, Entry<T>> | undefined;
	/** Whether an entry has another rank than 1, or another place than its number. */
	private ranked = false;
	private seq = 0;

	get size(): number {
		return this.items.length;
	}

	/** The position the next entry gets: a frame records it when it starts. */
	get mark(): number {
		return this.seq;
	}

	/** The entry of `o`: most statements leave few, which need no map. */
	private entry(o: unknown): Entry<T> | undefined {
		if (this.entries) return this.entries.get(o);
		for (let i = this.items.length - 1; i >= 0; i--)
			if (this.items[i]!.o === o) return this.items[i];
		return undefined;
	}

	/** `order` is the place of an object held since an earlier `mark`. */
	push(o: T, depth: number, order?: number): void {
		const old = this.entry(o);
		if (old) old.moved = true;
		const seq = this.seq++;
		const place = old?.order ?? order ?? seq;
		if (place !== seq) this.ranked = true;
		const entry = { o, depth, seq, rank: old?.rank ?? 1, order: place, moved: false };
		this.items.push(entry);
		if (this.entries) this.entries.set(o, entry);
		else if (this.items.length > UNMAPPED) {
			this.entries = new Map();
			for (const item of this.items) this.entries.set(item.o, item);
		}
	}

	/** Collects the object `v` holds, if it waits here, before (0) or after (2) others (1). */
	rank(v: Value, rank: number): void {
		if (this.items.length === 0 || v.vt !== 9) return;
		const item = this.entry(v.v);
		if (!item || item.rank === rank) return;
		item.rank = rank;
		this.ranked = true;
	}

	/** The place of the first of `values` that waits here. */
	private first(values: readonly Value[]): number {
		let place = Infinity;
		for (const v of values)
			if (v.vt === 9) place = Math.min(place, this.entry(v.v)?.order ?? Infinity);
		return place;
	}

	/**
	 * Puts what a statement made since `mark` before the first of `others`: the object of a call is
	 * found after its arguments, but stands before them.
	 */
	precede(mark: number, others: readonly Value[]): void {
		const place = this.first(others);
		if (place >= mark) return;
		const width = this.seq - mark + 1;
		for (let i = this.items.length - 1; i >= 0 && this.items[i]!.seq >= mark; i--) {
			const item = this.items[i]!;
			if (item.order < mark) continue;
			item.order = place - 0.5 + (0.4 * (item.order - mark)) / width;
			this.ranked = true;
		}
	}

	/** Puts the objects among `values` just after the first of `others`, or last without them. */
	follow(values: readonly Value[], others?: readonly Value[]): void {
		const place = others ? this.first(others) : this.seq;
		if (place === Infinity) return;
		values.forEach((v, i) => {
			const item = v.vt === 9 ? this.entry(v.v) : undefined;
			if (!item) return;
			item.order = place + (0.4 * (i + 1)) / (values.length + 1);
			this.ranked = true;
		});
	}

	/** Removes and returns what a statement at `depth`, in a frame begun at `since`, collects. */
	take(depth: number, since: number): T[] {
		const only = this.items[0];
		if (this.items.length === 1 && only && only.seq >= since && only.depth >= depth) {
			this.items.length = 0;
			this.entries = undefined;
			this.ranked = false;
			return [only.o];
		}
		// Sequence numbers increase. A nested release only needs the new suffix,
		// even if many temporaries are still held by an outer call.
		let start = this.items.length;
		while (start > 0 && this.items[start - 1]!.seq >= since) start--;
		const due: Entry<T>[] = [];
		let write = start;
		for (let i = start; i < this.items.length; i++) {
			const item = this.items[i]!;
			if (item.moved) continue;
			if (item.depth >= depth) {
				due.push(item);
				this.entries?.delete(item.o);
			} else this.items[write++] = item;
		}
		this.items.length = write;
		if (this.ranked) due.sort((a, b) => a.rank - b.rank || a.order - b.order);
		if (write === 0) {
			this.ranked = false;
			this.entries = undefined;
		}
		return due.map((item) => item.o);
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
	env: VbaEnv = DEFAULT_ENV,
): undefined | Promise<void> {
	if (queue.size === 0) return undefined;
	const due: T[] = [];
	let scheduled = 0;
	let processed = 0;
	const swallow = (restore: () => void, e: unknown): void => {
		if (escapes(e)) throw e;
		restore();
	};
	const next = (): undefined | Promise<void> => {
		for (;;) {
			// Excel releases a terminating object's fields before moving to the next
			// owner. A stack avoids recursive calls for deeply nested objects.
			if (queue.mark > since) {
				const added = queue.take(depth, since);
				since = queue.mark;
				scheduled += added.length;
				if (scheduled > env.limits.maxIterations)
					throw new VbaAbort('limit', 'Object cleanup exceeded the runtime iteration limit');
				for (let i = added.length - 1; i >= 0; i--) due.push(added[i] as T);
			}
			if (due.length === 0) return undefined;
			if (++processed % WORK_REPORT_MIN === 0) env.meter?.poll?.();
			const restore = err.save();
			let r: unknown;
			try {
				r = terminate(due.pop() as T);
			} catch (e) {
				swallow(restore, e);
				continue;
			}
			if (r instanceof Promise)
				return r.then(next, (e: unknown) => {
					swallow(restore, e);
					return next();
				});
		}
	};
	return next();
}
