import type { NameRef } from '../ast/expressions';
import type { WordToken } from '../tokens';

/** The name a word token spells. */
export function nameRefOf(token: WordToken): NameRef {
	return {
		kind: 'NameRef',
		span: token.span,
		name: token.name,
		suffix: token.suffix,
		bracketed: token.bracketed,
	};
}
