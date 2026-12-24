// The operators on two whole numbers (Integer or Long), and And and Or of two Booleans, which most
// loops are made of. Each gives what the runtime's operator gives, or leaves the operands to it:
// anything of another type, a result out of range, a division by zero or by a negative number.
import type { BinaryOperator } from '../lang/index';
import { vBool, vInt, vLng, type Value, type VbaSession } from '../runtime/index';

type BinaryFn = (a: Value, b: Value, s: VbaSession) => Value;

/** `r` as the operator's result, unless it needs a wider type: Integer from two Integers. */
function whole(r: number, a: Value, b: Value): Value | undefined {
	// There is no negative zero among whole numbers.
	if (a.vt === 2 && b.vt === 2) return r >= -32768 && r <= 32767 ? vInt(r + 0) : undefined;
	return r >= -2147483648 && r <= 2147483647 ? vLng(r + 0) : undefined;
}

const isWhole = (v: Value): v is Extract<Value, { vt: 2 | 3 }> => v.vt === 2 || v.vt === 3;

/** `full`, the runtime's operator `op`, with the common operands worked out here. */
export function withWhole(op: BinaryOperator, full: BinaryFn): BinaryFn {
	switch (op) {
		case '+':
			return (a, b, s) =>
				(isWhole(a) && isWhole(b) ? whole(a.v + b.v, a, b) : undefined) ?? full(a, b, s);
		case '-':
			return (a, b, s) =>
				(isWhole(a) && isWhole(b) ? whole(a.v - b.v, a, b) : undefined) ?? full(a, b, s);
		case '*':
			return (a, b, s) =>
				(isWhole(a) && isWhole(b) ? whole(a.v * b.v, a, b) : undefined) ?? full(a, b, s);
		case '\\':
			return (a, b, s) =>
				(isWhole(a) && isWhole(b) && b.v > 0 ? whole(Math.trunc(a.v / b.v), a, b) : undefined) ??
				full(a, b, s);
		case 'Mod':
			return (a, b, s) =>
				(isWhole(a) && isWhole(b) && b.v > 0 ? whole(a.v % b.v, a, b) : undefined) ?? full(a, b, s);
		case '=':
			return (a, b, s) => (isWhole(a) && isWhole(b) ? vBool(a.v === b.v) : full(a, b, s));
		case '<>':
			return (a, b, s) => (isWhole(a) && isWhole(b) ? vBool(a.v !== b.v) : full(a, b, s));
		case '<':
			return (a, b, s) => (isWhole(a) && isWhole(b) ? vBool(a.v < b.v) : full(a, b, s));
		case '>':
			return (a, b, s) => (isWhole(a) && isWhole(b) ? vBool(a.v > b.v) : full(a, b, s));
		case '<=':
			return (a, b, s) => (isWhole(a) && isWhole(b) ? vBool(a.v <= b.v) : full(a, b, s));
		case '>=':
			return (a, b, s) => (isWhole(a) && isWhole(b) ? vBool(a.v >= b.v) : full(a, b, s));
		case 'And':
			return (a, b, s) => (a.vt === 11 && b.vt === 11 ? vBool(a.v && b.v) : full(a, b, s));
		case 'Or':
			return (a, b, s) => (a.vt === 11 && b.vt === 11 ? vBool(a.v || b.v) : full(a, b, s));
		default:
			return full;
	}
}
