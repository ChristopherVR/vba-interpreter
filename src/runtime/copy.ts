// Value semantics of assignment: arrays and UDTs are copied, everything else is immutable.
import type { Value } from './value';

/** The value an assignment stores: arrays and UDTs deep-copied, scalars and objects as they are. */
export function copyValue(v: Value): Value {
	if (v.vt === 8192) return { vt: 8192, v: v.v.copy() };
	if (v.vt === 36) return { vt: 36, v: v.v.copy() };
	return v;
}
