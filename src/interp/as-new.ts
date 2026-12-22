// As New ([MS-VBAL] 5.2.3.1): a variable, element or field gets its object when it is read without
// one. A compiled read waits for a Class_Initialize that waits on its host; any other cannot.
import type { Ref, Value } from '../runtime/index';
import type { MaybePromise } from './async';
import type { RunContext } from './run-context';

/** Makes the object of an As New place; `later` waits for an asynchronous Class_Initialize. */
export interface Creator {
	(): Value;
	later(run: RunContext): MaybePromise<Value>;
}

/** What `read` of an As New place gives: its object, made first by `create` when there is none. */
export function ensured(
	place: Ref,
	create: (run: RunContext) => MaybePromise<Value>,
	run: RunContext,
	empty: () => boolean,
): MaybePromise<Value> {
	if (!empty()) return place.get();
	const keep = (v: Value): Value => {
		if (empty()) place.set(v);
		return place.get();
	};
	const made = create(run);
	return made instanceof Promise ? made.then(keep) : keep(made);
}

/**
 * Makes the object of an element or a field. A debugger that pauses in its Class_Initialize is told
 * the pause is synchronous, as for every other read of storage, until a host makes it wait.
 */
export const partly =
	(create: Creator) =>
	(run: RunContext): MaybePromise<Value> =>
		run.debugger ? run.debugger.synchronous(() => create.later(run)) : create.later(run);

export const isNothing = (v: Value | undefined): boolean => v?.vt === 9 && v.v === null;
