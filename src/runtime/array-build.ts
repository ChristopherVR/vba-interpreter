// Arrays built from values rather than declared: the `Array` function and a ParamArray
// (`arrayOf`), and the Let-assignment of a whole array to a resizable array variable
// (`assignArray`).
import { VbaArray } from './array';
import { byteLength } from './binary-string';
import { toLng } from './coerce-num';
import { CopyBudget, copyValue } from './copy';
import { chargeWork, pollWork, DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkArraySize } from './limits';
import { VT, vArr, vByte, type Value } from './value';

/** Builds a one-dimensional Variant array from values (the `Array` function, ParamArray). */
export function arrayOf(values: readonly Value[], lo = 0, env: VbaEnv = DEFAULT_ENV): VbaArray {
	const a = new VbaArray(VT.Variant, [], { env });
	if (values.length === 0) {
		a.bounds = [{ lo, hi: lo - 1 }];
		return a;
	}
	checkArraySize(values.length, 1, env.limits);
	a.bounds = [{ lo, hi: lo + values.length - 1 }];
	const budget = new CopyBudget(env);
	a.data = values.map((v) => copyValue(v, budget));
	return a;
}

/** Basic DimArray takes one inclusive upper bound per argument. As with
 * Dim, an omitted lower bound comes from the declaring module. */
export function basicDimArray(
	upper: readonly Value[],
	env: VbaEnv = DEFAULT_ENV,
	base: 0 | 1 = 0,
): Value {
	checkArraySize(0, Math.max(1, upper.length), env.limits);
	if (!upper.length) return vArr(arrayOf([], base, env));
	const bounds = upper.map((v) => ({ lo: base, hi: toLng(v, env) }));
	return vArr(new VbaArray(VT.Variant, bounds, { env }));
}

/**
 * Let-assignment of a whole array to a resizable array variable ([MS-VBAL] 5.5.1.2.6-7): a copy
 * when the element types match (a Variant array takes only a Variant array), a String's bytes for
 * a Byte array, else error 13.
 */
export function assignArray(
	elemVt: number,
	v: Value,
	env: VbaEnv = DEFAULT_ENV,
	fixedStringLength?: number,
): VbaArray {
	if (v.vt === 8 && elemVt === VT.Byte) {
		const size = byteLength(v);
		checkArraySize(size, 1, env.limits);
		chargeWork(env, size);
		const a = new VbaArray(VT.Byte, [], { env });
		a.bounds = [{ lo: 0, hi: size - 1 }];
		for (let i = 0; i < v.v.length; i++) {
			if (i % 4096 === 0) pollWork(env);
			const u = v.v.charCodeAt(i);
			a.data.push(vByte(u & 0xff), vByte(u >> 8));
		}
		if (v.tailByte !== undefined) a.data.push(vByte(v.tailByte));
		return a;
	}
	if (v.vt !== 8192) throw new VbaRuntimeError(13);
	// "Can't assign to an array": the array on the left is resizable and "the types of the array
	// match", so Variant() takes no Long() either and keeps its declared element type.
	if (v.v.elemVt !== elemVt || v.v.fixedStringLength !== fixedStringLength)
		throw new VbaRuntimeError(13);
	return v.v.copy(true);
}
