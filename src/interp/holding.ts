// Holding what a statement has evaluated while more code runs: no variable counts it, so code that
// drops the last one would end the object early (compile/held.ts says where that can happen).
import { vArr, vUdt, type Ref, type Value } from '../runtime/index';
import type { MaybePromise } from './async';
import { isHeld, release, retain } from './objects/lifetime';
import { ElementRef, FieldRef, TempCell } from './storage';

/** What of an evaluated operand has to be held: nothing for a scalar or a plain variable. */
function toHold(x: Value | Ref | null | undefined): Value | undefined {
	if (!x) return undefined;
	if (x instanceof TempCell) return isHeld(x.value) ? x.value : undefined;
	if (x instanceof ElementRef) return vArr(x.array);
	if (x instanceof FieldRef) return vUdt(x.udt);
	return 'get' in x || !isHeld(x) ? undefined : x;
}

/** Retains what `x` stands for, noting it in `held`. */
export function hold(x: Value | Ref | null | undefined, held: Value[]): void {
	const v = toHold(x);
	if (!v) return;
	retain(v);
	held.push(v);
}

/** Runs a call on `v`, an object already evaluated, while its arguments may still drop it. */
export function whileHeld<T>(v: Value, work: () => MaybePromise<T>): MaybePromise<T> {
	if (!isHeld(v)) return work();
	retain(v);
	let r: MaybePromise<T>;
	try {
		r = work();
	} catch (e) {
		release(v);
		throw e;
	}
	if (r instanceof Promise) return r.finally(() => release(v));
	release(v);
	return r;
}

/** `whileHeld` for `work(f, v)`, without a closure for each: an index that is likely a number. */
export function kept<F>(
	v: Value,
	f: F,
	work: (f: F, v: Value) => MaybePromise<Value>,
): MaybePromise<Value> {
	if (v.vt !== 8192) return whileHeld(v, () => work(f, v));
	v.v.retain();
	let r: MaybePromise<Value>;
	try {
		r = work(f, v);
	} catch (e) {
		v.v.release();
		throw e;
	}
	if (r instanceof Promise) return r.finally(() => v.v.release());
	v.v.release();
	return r;
}

/** `whileHeld` for a list of arguments or indexes. */
export function whileAllHeld<T>(
	list: Iterable<Value | Ref | null | undefined>,
	work: () => MaybePromise<T>,
): MaybePromise<T> {
	const held: Value[] = [];
	for (const x of list) hold(x, held);
	return held.length === 0 ? work() : letGo(held, work);
}

/** Runs `work`, then releases what is `held`. */
export function letGo<T>(held: readonly Value[], work: () => MaybePromise<T>): MaybePromise<T> {
	const end = (): void => {
		for (const v of held) release(v);
	};
	let r: MaybePromise<T>;
	try {
		r = work();
	} catch (e) {
		end();
		throw e;
	}
	if (r instanceof Promise) return r.finally(end);
	end();
	return r;
}
