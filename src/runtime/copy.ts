// Value semantics of assignment ([MS-VBAL] 5.4.3.8): arrays and UDTs are copied, everything else
// (scalars, strings, object references) is immutable or shared by design.
//
// The copy-on-assign rule: the STORES copy, executors never do. Every place a value is stored
// (Cell and cell(), refOf's setter, VbaArray.set and set1, Udt.set, Collection.Add, arrayOf and
// assignArray) passes it through `copyValue`, so `b = a` followed by `a(0) = 2` leaves b alone
// whatever path the executor took. Reads return the stored value itself.
import { chargeWork, DEFAULT_ENV, pollWork, type VbaEnv } from './env';
import { checkNestedSize } from './limits';
import type { Value } from './value';

/** A container a copy walks: an array's elements or a UDT's fields. */
export interface CopySlots {
	/** A new container of the same shape whose slots are the same values (not yet copied). */
	shallowCopy(): CopySlots;
	/** The stored values, writable in place. */
	readonly slots: Value[];
	/** The environment whose limits and time budget a copy keeps to. */
	readonly env?: VbaEnv;
}

/** What a nested container costs beside its elements, in elements (`maxNestedElements`). */
export const ARRAY_WEIGHT = 8;
export const RECORD_WEIGHT = 2;

/** Elements copied between two looks at the clock. */
const POLL_EVERY = 4096;

/**
 * Counts what copies produce: the values of one statement share one, so `Array(a, a)` cannot
 * double a value past the limit, and a long copy stops at the run's time limit.
 */
export class CopyBudget {
	private copied = 0;
	private charged = 0;
	private nextPoll = POLL_EVERY;

	constructor(private readonly env: VbaEnv) {}

	take(n: number): void {
		this.copied += n;
		if (this.copied < this.nextPoll) return;
		checkNestedSize(this.copied, this.env.limits);
		pollWork(this.env);
		chargeWork(this.env, this.copied - this.charged);
		this.charged = this.copied;
		this.nextPoll = this.copied + POLL_EVERY;
	}
}

const isContainer = (v: Value): v is Value & { v: CopySlots } => v.vt === 8192 || v.vt === 36;

/**
 * The value an assignment stores: arrays and UDTs deep-copied, scalars and objects as they are.
 * Iterative, so any nesting depth is copied without exhausting the stack, and a container reached
 * twice (or through itself) is copied once. Error 7 when it holds more than `maxNestedElements`.
 */
export function copyValue(v: Value, budget?: CopyBudget): Value {
	if (!isContainer(v)) return v;
	const work = budget ?? new CopyBudget(v.v.env ?? DEFAULT_ENV);
	const seen = new Map<CopySlots, Value>();
	const clone = (x: Value & { v: CopySlots }): Value => {
		work.take(x.v.slots.length + (x.vt === 8192 ? ARRAY_WEIGHT : RECORD_WEIGHT));
		const copy = { vt: x.vt, v: x.v.shallowCopy() } as Value;
		seen.set(x.v, copy);
		pending.push(copy as Value & { v: CopySlots });
		return copy;
	};
	const pending: (Value & { v: CopySlots })[] = [];
	const root = clone(v);
	for (let c = pending.pop(); c; c = pending.pop()) {
		const slots = c.v.slots;
		for (let i = 0; i < slots.length; i++) {
			const e = slots[i] as Value;
			if (isContainer(e)) slots[i] = seen.get(e.v) ?? clone(e);
		}
	}
	return root;
}
