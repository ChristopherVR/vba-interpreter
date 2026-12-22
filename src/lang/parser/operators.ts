import type { BinaryOperator } from '../ast/expressions';
import type { Token } from '../tokens';
import type { TokenCursor } from './cursor';

// Binding power of each binary operator ([MS-VBAL] 5.6.9), higher binds tighter. All are left
// associative, `^` included. Unary minus sits between `*` and `^`, `Not` below the comparisons.
export const PRECEDENCE: Readonly<Record<BinaryOperator, number>> = {
	Imp: 1,
	Eqv: 2,
	Xor: 3,
	Or: 4,
	And: 5,
	'=': 7,
	'<>': 7,
	'<': 7,
	'>': 7,
	'<=': 7,
	'>=': 7,
	Like: 7,
	Is: 7,
	'&': 8,
	'+': 9,
	'-': 9,
	Mod: 10,
	'\\': 11,
	'*': 12,
	'/': 12,
	'^': 14,
};
export const NOT_OPERAND = 7;
export const NEGATION_OPERAND = 13;
const WORD_OPERATORS: Readonly<Record<string, BinaryOperator>> = {
	mod: 'Mod',
	like: 'Like',
	is: 'Is',
	and: 'And',
	or: 'Or',
	xor: 'Xor',
	eqv: 'Eqv',
	imp: 'Imp',
};

export function binaryOperatorAt(token: Token): BinaryOperator | null {
	if (token.kind === 'punct')
		return token.value in PRECEDENCE ? (token.value as BinaryOperator) : null;
	if (token.kind === 'word' && !token.bracketed && token.suffix === null)
		return WORD_OPERATORS[token.lower] ?? null;
	return null;
}

const SPACED_COMPARISONS: Readonly<Record<string, BinaryOperator>> = {
	'<>': '<>',
	'><': '<>',
	'<=': '<=',
	'=<': '<=',
	'>=': '>=',
	'=>': '>=',
};

/** A comparison written as two characters with a space between (`< >`), which the editor joins. */
export function spacedComparisonAt(p: TokenCursor): BinaryOperator | null {
	const { token } = p;
	if (p.basic || token.kind !== 'punct') return null;
	const next = p.peek(1);
	return next.kind === 'punct' ? (SPACED_COMPARISONS[token.value + next.value] ?? null) : null;
}
