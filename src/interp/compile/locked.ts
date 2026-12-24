// An element of an array in a Variant that is passed by reference locks the array: until the call
// is over, the Variant takes no other value and the array no other size (error 10; conformance case
// element_locks). The call itself locks it in invoke.ts, what is here covers the rest of its list.
import type { Expression } from '../../lang/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import { ElementRef } from '../storage';
import type { Part } from './collect';
import type { Compiler, Eval } from './types';

/** An element of an array in a Variant: `v(0)`, where v is a variable. */
export const inVariant = (x: Compiler, e: Expression): boolean =>
	e.kind === 'CallOrIndex' && x.ctx.invocation(e)?.kind === 'dynamic' && x.isVariable(e);

/** Locks the array of an element until the list it belongs to has been evaluated. */
export function locked<T>(part: Part<T>): Part<T> {
	return (f) =>
		andThen(part(f), (r) => {
			if (r instanceof ElementRef && r.inVariant) {
				r.array.held++;
				(f.locking ??= []).push(r.array);
			}
			return r;
		});
}

/** Evaluates a list with `locked` parts, and unlocks them. */
export function unlocking<T>(work: (f: Frame) => MaybePromise<T>): (f: Frame) => MaybePromise<T> {
	return (f) => {
		const outer = f.locking;
		const own: NonNullable<typeof outer> = [];
		f.locking = own;
		const end = (): void => {
			f.locking = outer;
			for (const a of own) a.held--;
		};
		let r: MaybePromise<T>;
		try {
			r = work(f);
		} catch (e) {
			end();
			throw e;
		}
		if (r instanceof Promise) return r.finally(end);
		end();
		return r;
	};
}

/** The value of an element given to a property, which locks the array for the rest of its list. */
export function lockedValue(x: Compiler, e: Expression): Eval {
	const ref = locked(x.ref(e));
	return (f) => andThen(ref(f), (r) => r.get());
}
