// Arithmetic within a typed Double expression. Values at either end are
// ordinary numbers. Keep widened results private to the arithmetic chain.
import {
	calculate,
	integral,
	MAX_EXPONENT,
	narrow,
	widen,
	widenCurrency,
	type Extended,
} from '../numeric/extended';
import { toDbl } from './coerce-num';
import type { VbaEnv } from './env';
import { curCheck, divRoundEven } from './fixed';
import { vCur, type Value } from './value';
import { VbaRuntimeError } from './errors';

/** A numeric input or the result of a typed operation before storage as Double. */
export type DoubleIntermediate = number | Extended;

function parts(value: DoubleIntermediate): Extended {
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) throw new VbaRuntimeError(6);
		return widen(value);
	}
	// Runtime helpers also accept inputs from generated JS. Keep all BigInt
	// operations bounded, even when handed a malformed intermediate.
	if (
		!Number.isInteger(value.e) ||
		value.e < -16508 ||
		value.e > MAX_EXPONENT ||
		typeof value.m !== 'bigint' ||
		value.m <= -(1n << 64n) ||
		value.m >= 1n << 64n
	)
		throw new VbaRuntimeError(6);
	return value;
}

/** Compute one operation without an intervening store to a Double. */
export function extendedDouble(
	left: DoubleIntermediate,
	operator: '+' | '-' | '*' | '/',
	right: DoubleIntermediate,
): DoubleIntermediate {
	const a = parts(left);
	const b = parts(right);
	if (operator === '/' && b.m === 0n) throw new VbaRuntimeError(a.m === 0n ? 6 : 11);
	const result = calculate(operator, a, b);
	if (!result) throw new VbaRuntimeError(5);
	if (result.e > MAX_EXPONENT) throw new VbaRuntimeError(6);
	// Zero has no sign in a bigint mantissa. Keep it as a number so the
	// distinction survives multiplication, division, unary minus and CStr.
	if (result.m === 0n) {
		const negativeA = a.m < 0n || Object.is(left, -0);
		const negativeB = b.m < 0n || Object.is(right, -0);
		if (operator === '*' || operator === '/') return negativeA !== negativeB ? -0 : 0;
		return a.m === 0n && b.m === 0n && negativeA && (operator === '+' ? negativeB : !negativeB)
			? -0
			: 0;
	}
	return result;
}

/** Unary minus within a typed arithmetic expression. */
export function negateDouble(value: DoubleIntermediate): DoubleIntermediate {
	if (typeof value === 'number') return -value;
	const { m, e } = parts(value);
	return m === 0n ? -0 : { m: -m, e };
}

/** The unqualified VBA intrinsics operate directly on a typed numeric expression. */
export function intrinsicDouble(
	name: 'Abs' | 'Int' | 'Fix',
	value: DoubleIntermediate,
): DoubleIntermediate {
	if (typeof value === 'number') {
		if (!Number.isFinite(value)) throw new VbaRuntimeError(6);
		return name === 'Abs'
			? Math.abs(value)
			: name === 'Int'
				? Math.floor(value)
				: Math.trunc(value);
	}
	const x = parts(value);
	if (name === 'Abs') return x.m < 0n ? { m: -x.m, e: x.e } : x;
	const result = integral(x, name === 'Int');
	return result.m === 0n && x.m < 0n ? -0 : result;
}

/** Store an arithmetic result as a Double, raising VBA overflow if needed. */
export function finishDouble(value: DoubleIntermediate): number {
	const result = typeof value === 'number' ? value : narrow(parts(value));
	if (!Number.isFinite(result)) throw new VbaRuntimeError(6);
	return result;
}

/** Keep all four decimal places of a Currency in typed Double arithmetic.
 * For an explicit CDbl on a Variant, an Error converts to its numeric code. */
export function doubleOperand(value: Value, env?: VbaEnv): DoubleIntermediate {
	if (value.vt === 6) return widenCurrency(curCheck(value.v));
	return value.vt === 10 ? value.v : toDbl(value, env);
}

/** A typed expression stored directly to Currency rounds at four places,
 * without an intervening binary64 store. */
export function finishCurrency(value: DoubleIntermediate): Value {
	const { m, e } = parts(extendedDouble(value, '*', 10000));
	if (m === 0n || e < -64) return vCur(0n);
	if (e > 0) throw new VbaRuntimeError(6);
	return vCur(curCheck(divRoundEven(m, 1n << BigInt(-e))));
}
