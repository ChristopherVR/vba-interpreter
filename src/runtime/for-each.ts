// The cursor of `For Each element In group` ([MS-VBAL] 5.4.2.4), shared by the executors: an
// array's elements in storage order (the array is locked against ReDim and Erase, error 10, until
// the loop ends), or what an object enumerates, synchronously or not.
import type { VbaArray } from './array';
import { VbaRuntimeError } from './errors';
import { enumerateObject, type MaybePromise } from './host';
import { release, retain } from './lifetime';
import { EMPTY, type Value } from './value';

/** The source of a broken cursor (identity-checked). */
const BROKEN: Value = { vt: 0 };

/** Where the code of a loop lies, in the instruction numbers of its executor. */
export interface LoopRange {
	readonly from: { readonly pc: number };
	readonly to: { readonly pc: number };
}

export class ForEachCursor {
	/** The element `next` moved to. */
	current: Value = EMPTY;
	/**
	 * A loop whose start failed (an unallocated array raises 92): when Resume Next continues into
	 * it, the body runs once without an element, then `Next` raises 92 and leaves the loop.
	 */
	broken = false;
	private array: VbaArray | null = null;
	private i = 0;
	private items: Iterator<Value> | AsyncIterator<Value> | null = null;
	private closed = false;
	/** The Variant that holds the array is locked: a jump out of the loop frees it until one back. */
	private held = false;
	/** What the loop holds until it ends: the object it walks, and the items still to come. */
	private group: Value | null = null;
	private ahead: readonly Value[] = [];

	/**
	 * Starts the loop over a value: an array (92 when unallocated), or an object that enumerates
	 * (438 otherwise). Nothing raises 424 and any other value 13. With `range` the
	 * Variant that holds the array takes no other value inside the loop either (error 10).
	 */
	constructor(
		source: Value | VbaArray,
		private readonly range?: LoopRange,
	) {
		if (source === BROKEN) {
			this.broken = true;
			return;
		}
		const group: Value = 'vt' in source ? source : { vt: 8192, v: source };
		if (group.vt === 8192) {
			if (group.v.rank === 0) throw new VbaRuntimeError(92);
			this.array = group.v;
			// An array no variable holds lives, with what is in it, until the loop ends.
			this.array.retain();
			this.array.locked++;
			this.hold(range !== undefined);
			return;
		}
		if (group.vt !== 9) throw new VbaRuntimeError(13);
		if (group.v === null) throw new VbaRuntimeError(424);
		const items = enumerateObject(group.v);
		retain(group);
		this.group = group;
		if (Array.isArray(items)) {
			this.ahead = items as readonly Value[];
			for (const item of this.ahead) retain(item);
		}
		this.items =
			Symbol.asyncIterator in items
				? (items as AsyncIterable<Value>)[Symbol.asyncIterator]()
				: (items as Iterable<Value>)[Symbol.iterator]();
	}

	/** The cursor a failed start leaves, which holds what the loop was to walk until it closes. */
	static broken(group: Value | null = null): ForEachCursor {
		const cursor = new ForEachCursor(BROKEN);
		if (group) retain(group);
		cursor.group = group;
		return cursor;
	}

	/** Moves to the next element: false at the end (the cursor is then closed). */
	next = (): MaybePromise<boolean> => {
		if (this.closed) return false;
		if (this.broken) {
			if (this.i++ > 0) throw new VbaRuntimeError(92);
			return true;
		}
		const a = this.array;
		if (a) {
			if (this.i >= a.data.length) {
				this.close();
				return false;
			}
			this.current = a.data[this.i++] as Value;
			return true;
		}
		const r = (this.items as Iterator<Value> | AsyncIterator<Value>).next();
		const step = (res: IteratorResult<Value>): boolean => {
			if (res.done) {
				this.close();
				return false;
			}
			const passed = this.i++;
			if (passed > 0) this.drop(passed - 1);
			this.current = res.value;
			return true;
		};
		return r instanceof Promise ? r.then(step) : step(r);
	};

	/**
	 * Execution jumps from `from` to `pc`. Out of the loop the Variant may be assigned again, until a
	 * jump back (Resume in an error handler) goes on with the loop. A jump that starts outside, in a
	 * GoSub routine the loop called, frees nothing.
	 */
	jumped(pc: number, from: number = pc): void {
		const { range } = this;
		if (!range || this.closed || this.abandoned) return;
		const inside = (at: number): boolean => at >= range.from.pc && at < range.to.pc;
		if (inside(pc)) this.hold(true);
		else if (from === pc || inside(from)) this.hold(false);
	}

	/** An error in `Next` left the loop: what it locked stays so until the procedure ends. */
	abandoned = false;
	abandon(): void {
		this.abandoned = true;
	}

	private hold(on: boolean): void {
		if (on === this.held || !this.array) return;
		this.held = on;
		this.array.held += on ? 1 : -1;
	}

	/** Ends the loop early (Exit For, an error, the procedure ends): unlocks, returns the iterator. */
	close = (): void => {
		if (this.closed) return;
		this.closed = true;
		if (this.array) {
			this.array.locked--;
			this.hold(false);
			this.array.release();
			return;
		}
		void this.items?.return?.();
		for (let i = Math.max(this.i - 1, 0); i < this.ahead.length; i++) this.drop(i);
		if (this.group) release(this.group);
	};

	private drop(i: number): void {
		const item = this.ahead[i];
		if (item) release(item);
	}
}
