// Let to a member that has no Let of its own ([MS-VBAL] 5.4.3.8): when the member is read-only
// (error 383) and returns an object, its default member is assigned instead. This is Excel's
// `ActiveCell = 5` (Range has no Let; its result's Value is set) and `obj.Item(1) = 5`.
import { VbaRuntimeError } from './errors';
import type { MaybePromise, VbaObject } from './host';
import type { Value } from './value';

/** `o.name(args) = value`, falling back to the default member of what the member returns. */
export function letMember(
	o: VbaObject,
	name: string,
	args: readonly Value[],
	value: Value,
	/** Lets the default member of the returned object (an executor may route its own objects). */
	letDefault: (target: VbaObject, value: Value) => MaybePromise<void> = (t, v) => t.let('', [], v),
): MaybePromise<void> {
	const throughResult = (e: unknown): MaybePromise<void> => {
		if (!(e instanceof VbaRuntimeError) || e.number !== 383 || name === '') throw e;
		const got = o.get(name, args);
		const assign = (target: Value): MaybePromise<void> => {
			if (target.vt !== 9 || target.v === null) throw e;
			return letDefault(target.v, value);
		};
		return got instanceof Promise ? got.then(assign) : assign(got);
	};
	let r: MaybePromise<void>;
	try {
		r = o.let(name, args, value);
	} catch (e) {
		return throughResult(e);
	}
	return r instanceof Promise ? r.catch(throughResult) : undefined;
}
