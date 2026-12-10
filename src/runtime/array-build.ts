// Arrays built from values rather than declared: the `Array` function and a ParamArray
// (`arrayOf`), and the Let-assignment of a whole array to a resizable array variable
// (`assignArray`).
import { VbaArray } from './array';
import { copyValue } from './copy';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkArraySize } from './limits';
import { VT, vByte, type Value } from './value';

/** Builds a one-dimensional Variant array from values (the `Array` function, ParamArray). */
export function arrayOf(values: readonly Value[], lo = 0, env: VbaEnv = DEFAULT_ENV): VbaArray {
	const a = new VbaArray(VT.Variant, [], { env });
	if (values.length === 0) {
		a.bounds = [{ lo, hi: lo - 1 }];
		return a;
	}
	checkArraySize(values.length, 1, env.limits);
	a.bounds = [{ lo, hi: lo + values.length - 1 }];
	a.data = values.map(copyValue);
	return a;
}

/**
 * Let-assignment of a whole array to a resizable array variable ([MS-VBAL] 5.5.1.2.6-7): a copy
 * when the element types match, a String's bytes for a Byte array, else error 13.
 */
export function assignArray(
	elemVt: number,
	v: Value,
	env: VbaEnv = DEFAULT_ENV,
	fixedStringLength?: number,
): VbaArray {
	if (v.vt === 8 && elemVt === VT.Byte) {
		checkArraySize(v.v.length * 2, 1, env.limits);
		const a = new VbaArray(VT.Byte, [], { env });
		a.bounds = [{ lo: 0, hi: v.v.length * 2 - 1 }];
		for (let i = 0; i < v.v.length; i++) {
			const u = v.v.charCodeAt(i);
			a.data.push(vByte(u & 0xff), vByte(u >> 8));
		}
		return a;
	}
	if (v.vt !== 8192) throw new VbaRuntimeError(13);
	if (
		(elemVt !== VT.Variant && v.v.elemVt !== elemVt) ||
		v.v.fixedStringLength !== fixedStringLength
	)
		throw new VbaRuntimeError(13);
	return v.v.copy(true);
}
