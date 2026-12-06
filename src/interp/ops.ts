// The operators as the interpreter calls them: one adapter over the runtime's operator functions,
// with the strict-overflow, Option Compare and typed-comparison flags fixed at compile time.
import type { BinaryOperator, UnaryOperator } from '../lang/index';
import {
	CMP_TEXT,
	CMP_TYPED,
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
	/** An operand of a comparison is not a Variant ([MS-VBAL] 5.6.9.8.1). */
	readonly typed: boolean;
}

/** The function of a binary operator (`Is` compares objects and needs no default values). */
export function binaryOperator(op: BinaryOperator, flags: OperatorFlags): BinaryFn {
	const { strict } = flags;
	const mode = (flags.compareText ? CMP_TEXT : 0) | (flags.typed ? CMP_TYPED : 0);
	switch (op) {
		case '+':
			return (a, b, s) => add(a, b, strict, s.locale);
		case '-':
			return (a, b, s) => sub(a, b, strict, s.locale);
		case '*':
			return (a, b, s) => mul(a, b, strict, s.locale);
		case '/':
			return (a, b, s) => div(a, b, strict, s.locale);
		case '\\':
			return (a, b, s) => idiv(a, b, strict, s.locale);
		case 'Mod':
			return (a, b, s) => mod(a, b, strict, s.locale);
		case '^':
			return (a, b, s) => pow(a, b, s.locale);
		case '&':
			return (a, b, s) => cat(a, b, s.locale, s.limits);
		case '=':
			return (a, b, s) => eq(a, b, mode, s.locale);
		case '<>':
			return (a, b, s) => ne(a, b, mode, s.locale);
		case '<':
			return (a, b, s) => lt(a, b, mode, s.locale);
		case '>':
			return (a, b, s) => gt(a, b, mode, s.locale);
		case '<=':
			return (a, b, s) => le(a, b, mode, s.locale);
		case '>=':
			return (a, b, s) => ge(a, b, mode, s.locale);
		case 'Like':
			return (a, b, s) => like(a, b, flags.compareText, s.locale, s.limits);
		case 'Is':
			return (a, b) => is(a, b);
		case 'And':
			return (a, b, s) => and(a, b, s.locale);
		case 'Or':
			return (a, b, s) => or(a, b, s.locale);
		case 'Xor':
			return (a, b, s) => xor(a, b, s.locale);
		case 'Eqv':
			return (a, b, s) => eqv(a, b, s.locale);
		case 'Imp':
			return (a, b, s) => imp(a, b, s.locale);
	}
}

export function unaryOperator(op: UnaryOperator, strict: boolean): UnaryFn {
	switch (op) {
		case '-':
			return (a, s) => neg(a, strict, s.locale);
		case 'Not':
			return (a, s) => not(a, s.locale);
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
