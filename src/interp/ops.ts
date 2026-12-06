// The operators as the interpreter calls them: one adapter over the runtime's operator functions,
// with the strict-overflow, Option Compare and typed-comparison flags fixed at compile time. The
// session is the environment every runtime operation reads (locale, limits, clock).
import type { BinaryOperator, UnaryOperator } from '../lang/index';
import {
	VbaRuntimeError,
	add,
	and,
	cat,
	div,
	eq,
	eqv,
	ge,
	gt,
	idiv,
	imp,
	is,
	le,
	like,
	lt,
	mod,
	mul,
	ne,
	neg,
	not,
	or,
	pow,
	sub,
	xor,
	type CompareMode,
	type Value,
	type VbaSession,
} from '../runtime/index';
import type { MaybeValue } from './async';

export type BinaryFn = (a: Value, b: Value, s: VbaSession) => Value;
export type UnaryFn = (a: Value, s: VbaSession) => Value;

export interface OperatorFlags {
	/** No operand is declared Variant: integer overflow raises error 6 instead of widening. */
	readonly strict: boolean;
	/** `Option Compare Text` in the module. */
	readonly compareText: boolean;
	/** An operand of a comparison has a declared type ([MS-VBAL] 5.6.9.8.1). */
	readonly typed: boolean;
}

/** The function of a binary operator (`Is` compares objects and needs no default values). */
export function binaryOperator(op: BinaryOperator, flags: OperatorFlags): BinaryFn {
	const { strict, typed } = flags;
	const compare: CompareMode = flags.compareText ? 1 : 0;
	switch (op) {
		case '+':
			return (a, b, s) => add(a, b, strict, s);
		case '-':
			return (a, b, s) => sub(a, b, strict, s);
		case '*':
			return (a, b, s) => mul(a, b, strict, s);
		case '/':
			return (a, b, s) => div(a, b, strict, s);
		case '\\':
			return (a, b, s) => idiv(a, b, strict, s);
		case 'Mod':
			return (a, b, s) => mod(a, b, strict, s);
		case '^':
			return (a, b, s) => pow(a, b, s);
		case '&':
			return (a, b, s) => cat(a, b, s);
		case '=':
			return (a, b, s) => eq(a, b, compare, typed, s);
		case '<>':
			return (a, b, s) => ne(a, b, compare, typed, s);
		case '<':
			return (a, b, s) => lt(a, b, compare, typed, s);
		case '>':
			return (a, b, s) => gt(a, b, compare, typed, s);
		case '<=':
			return (a, b, s) => le(a, b, compare, typed, s);
		case '>=':
			return (a, b, s) => ge(a, b, compare, typed, s);
		case 'Like':
			return (a, b, s) => like(a, b, compare, s);
		case 'Is':
			return (a, b) => is(a, b);
		case 'And':
			return (a, b, s) => and(a, b, strict, s);
		case 'Or':
			return (a, b, s) => or(a, b, strict, s);
		case 'Xor':
			return (a, b, s) => xor(a, b, strict, s);
		case 'Eqv':
			return (a, b, s) => eqv(a, b, strict, s);
		case 'Imp':
			return (a, b, s) => imp(a, b, strict, s);
	}
}

export function unaryOperator(op: UnaryOperator, strict: boolean): UnaryFn {
	switch (op) {
		case '-':
			return (a, s) => neg(a, strict, s);
		case 'Not':
			return (a, s) => not(a, strict, s);
		case '+':
			return (a) => a;
	}
}

/**
 * The simple data value of a value: an object's default member, followed until it is not an
 * object ([MS-VBAL] 5.6.2.2). Synchronous unless the host answers with a Promise.
 */
export function scalarOf(v: Value, depth = 0): MaybeValue {
	if (v.vt !== 9) return v;
	if (v.v === null) throw new VbaRuntimeError(91);
	if (depth > 16) throw new VbaRuntimeError(443);
	const r = v.v.get('', []);
	if (r instanceof Promise) return r.then((x) => scalarOf(x, depth + 1));
	return r.vt === 9 ? scalarOf(r, depth + 1) : r;
}
