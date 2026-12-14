// Concatenation ([MS-VBAL] 5.6.9.4) and the String a Byte() array spells.
import { binaryString, byteAt, byteLength, fromByteArray, packBytes } from './binary-string';
import { scalar, toStr } from './coerce';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { EMPTY_STR, NULL, vStr, type Value, type VStr } from './value';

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
	const size = byteLength(x) + byteLength(y);
	checkStringLength(Math.ceil(size / 2), env.limits);
	if (x.tailByte === undefined) {
		chargeWork(env, Math.ceil(size / 2));
		return binaryString(x.v + y.v, y.tailByte);
	}
	chargeWork(env, x.v.length);
	// Repack only the appended stream, keeping a long prefix intact.
	const shifted = packBytes(
		1 + byteLength(y),
		(i) => (i === 0 ? x.tailByte! : byteAt(y, i - 1)),
		env,
	);
	return binaryString(x.v + shifted.v, shifted.tailByte);
}

function catPart(v: Value, env: VbaEnv): VStr {
	if (v.vt === 8) return v;
	if (v.vt === 1) return EMPTY_STR;
	if (v.vt === 10 || v.vt === 36) return mismatch();
	if (v.vt === 8192) {
		if (v.v.elemVt !== 17 || v.v.rank !== 1) return mismatch();
		return fromByteArray(v, env);
	}
	return vStr(toStr(v, env));
}

/** The complete UTF-16 units of a byte sequence, returned as plain JS text. */
export function bytesToStr(bytes: readonly number[]): string {
	return packBytes(bytes.length, (i) => bytes[i] ?? 0, DEFAULT_ENV).v;
}
