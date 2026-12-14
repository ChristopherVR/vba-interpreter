import { scalar, toStr } from './coerce';
import type { VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { VT, vStr, type Value, type VStr } from './value';

/** A string argument: Null gives `undefined` (the caller returns Null or raises 94). */
export function stringValue(v: Value, env: VbaEnv): VStr | undefined {
	v = scalar(v);
	// Explicit CStr can format Error values, but implicit text arguments cannot.
	if (v.vt === VT.Error) throw new VbaRuntimeError(13);
	if (v.vt === VT.String) return v;
	return v.vt === VT.Null ? undefined : vStr(toStr(v, env));
}
