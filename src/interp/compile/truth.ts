// Conditions ([MS-VBAL] 5.4.2.5 If, 5.4.2.x loops): the simple value Let-coerced to Boolean, with
// Null counting as False.
import { toBool, type Value, type VbaSession } from '../../runtime/index';
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';
import type { Eval } from './types';

export const isTrue = (v: Value, s: VbaSession): boolean =>
	v.vt === 11 ? v.v : v.vt === 1 ? false : toBool(v, s.locale);

/** A condition: `scalar` must already give the simple value. */
export function condition(scalar: Eval): (f: Frame) => MaybePromise<boolean> {
	return (f) => {
		const v = scalar(f);
		return v instanceof Promise ? v.then((y) => isTrue(y, f.session)) : isTrue(v, f.session);
	};
}
