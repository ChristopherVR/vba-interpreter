import type { TypeSuffix } from '../tokens';

/**
 * Whether the character after a `&` or `^` that follows a literal or name starts an operand, in
 * which case the character is the operator, not a type suffix (`a&b` is concatenation).
 */
export function startsOperand(ch: string): boolean {
	return /^[\p{L}\p{N}_(.[\]"&#]$/u.test(ch);
}

/** The type-declaration character ([MS-VBAL] 3.3.5.3) at `at`, if the character there is one. */
export function readSuffix(source: string, at: number): TypeSuffix | null {
	const ch = source.charAt(at);
	if (ch === '%' || ch === '@' || ch === '$' || ch === '#') return ch;
	// `rs!Name` is the bang operator, `x!` a Single suffix.
	if (ch === '!') return /^[\p{L}_[]$/u.test(source.charAt(at + 1)) ? null : '!';
	if (ch === '&' || ch === '^') return startsOperand(source.charAt(at + 1)) ? null : ch;
	return null;
}
