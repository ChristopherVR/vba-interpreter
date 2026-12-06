// A store that counts the references it holds (lifetime.ts): a Collection or a Dictionary. Objects
// it holds are retained while the store is alive and released when the program removes them, and
// when the last counted reference to the store itself goes, it releases everything it holds, so
// Class_Terminate of an object only the store held runs when the store goes, as in Office
// (conformance cases coll_terminate, dict_terminate and dict_terminate_scope). A store that comes
// back to life within the same statement (a function's result on its way to a variable) takes its
// references back before any Terminate runs, since Terminate waits for the end of the statement.
import { counted, countsReferences, release, retain, type Counted } from './lifetime';
import type { Value } from './value';

export abstract class CountingStore implements Counted {
	private refs = 0;
	private escaped = false;
	/** True while nothing references the store: it holds no references then. */
	private dropped = false;

	/** Every value the store holds (items and, for a Dictionary, keys). */
	protected abstract held(): Iterable<Value>;

	/** Counts a reference the store now holds. */
	protected hold(v: Value): void {
		if (!this.dropped) retain(v);
	}

	/** Gives back a reference the store no longer holds. */
	protected letGo(v: Value): void {
		if (!this.dropped) release(v);
	}

	retain(): void {
		this.refs++;
		if (this.dropped) this.takeBack();
	}

	release(): void {
		if (this.refs > 0) this.refs--;
		if (this.refs > 0 || this.escaped || this.dropped) return;
		this.dropped = true;
		for (const v of this.held()) release(v);
	}

	/** The store is now held where references are not counted: it keeps its references. */
	escape(): void {
		this.escaped = true;
		if (this.dropped) this.takeBack();
	}

	private takeBack(): void {
		this.dropped = false;
		for (const v of this.held()) retain(v);
	}
}

/**
 * Marks `o`, the object a program sees, as counted and as a counting store, with `store`'s
 * `retain`, `release` and `escape`.
 */
export function countingObject<T extends object>(o: T, store: Counted): T & Counted {
	const methods: Counted = {
		retain: () => store.retain(),
		release: () => store.release(),
		escape: () => store.escape(),
	};
	return counted(countsReferences(Object.assign(o, methods)));
}
