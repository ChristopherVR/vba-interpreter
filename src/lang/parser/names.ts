import type { NameRef, TypeRef } from '../ast/expressions';
import { BUILTIN_TYPES } from '../keywords';
import { emptySpanAt } from '../span';
import type { WordToken } from '../tokens';
import type { ParserState } from './cursor';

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

/** Parses a possibly qualified type name: `Long`, `Collection`, `Excel.Worksheet`. */
export function parseTypeRef(p: ParserState): TypeRef {
	const start = p.token;
	const parts: NameRef[] = [];
	for (;;) {
		const token = p.token;
		if (token.kind !== 'word') {
			p.expected('identifier');
			break;
		}
		p.advance();
		parts.push(nameRefOf(token));
		if (!p.isPunct('.') || p.peek(1).kind !== 'word') break;
		p.advance();
	}
	const first = parts[0];
	const builtin =
		parts.length === 1 && first && !first.bracketed
			? (BUILTIN_TYPES.get(first.name.toLowerCase()) ?? null)
			: null;
	return {
		kind: 'TypeRef',
		span: parts.length ? p.spanFrom(start) : emptySpanAt(start.span.start),
		name: parts.map((part) => part.name).join('.'),
		parts,
		builtin,
	};
}
