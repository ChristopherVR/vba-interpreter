// Concatenation ([MS-VBAL] 5.6.9.4) and the String a Byte() array spells.
import { scalar, toStr } from './coerce';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { NULL, vStr, type Value } from './value';

const mismatch = (): never => {
	throw new VbaRuntimeError(13);
};

/** `a & b` ([MS-VBAL] 5.6.9.4): Null only when both are Null. */
export function cat(a: Value, b: Value, env: VbaEnv = DEFAULT_ENV): Value {
	a = scalar(a);
	b = scalar(b);
	if (a.vt === 1 && b.vt === 1) return NULL;
	const x = catPart(a, env);
	const y = catPart(b, env);
	checkStringLength(x.length + y.length, env.limits);
	chargeWork(env, x.length + y.length);
	return vStr(x + y);
}

function catPart(v: Value, env: VbaEnv): string {
	if (v.vt === 1) return '';
	if (v.vt === 10 || v.vt === 36) return mismatch();
	if (v.vt === 8192) {
		if (v.v.elemVt !== 17 || v.v.rank !== 1) return mismatch();
		return bytesToStr(v.v.values().map((x) => (x as { v: number }).v));
	}
	return toStr(v, env);
}

/** A string from UTF-16LE bytes (a trailing odd byte is dropped), as `Byte()` to String. */
export function bytesToStr(bytes: readonly number[]): string {
	let out = '';
	for (let i = 0; i + 1 < bytes.length; i += 2)
		out += String.fromCharCode((bytes[i] ?? 0) | ((bytes[i + 1] ?? 0) << 8));
	return out;
}
