import { parseHeader } from './header';
import { EXPRESSION_NAMES, TYPE_KEYWORDS } from './keywords';
import type { LexicalOptions } from './options';
import { SourceUnit } from './source-unit';
import type { Span } from './span';

export type HighlightKind =
	| 'keyword'
	| 'type'
	| 'identifier'
	| 'number'
	| 'string'
	| 'date'
	| 'comment'
	| 'operator'
	| 'punctuation'
	| 'directive'
	| 'continuation'
	| 'header'
	| 'invalid';

export interface HighlightToken {
	readonly kind: HighlightKind;
	readonly span: Span;
}

/** The lexical options: limits and how date literals are read. */
export type HighlightOptions = LexicalOptions;

const OPERATORS = new Set([
	'=',
	'<>',
	'<',
	'>',
	'<=',
	'>=',
	'+',
	'-',
	'*',
	'/',
	'\\',
	'^',
	'&',
	':=',
]);

/**
 * Classifies the source for syntax highlighting, in source order. It never fails on bad code
 * (bad characters come back as `invalid`); only a source over a hard limit throws
 * {@link VbaLangLimitError}. Conditional compilation is not applied: every branch is coloured.
 */
export function tokenizeForHighlight(
	source: string,
	options: HighlightOptions = {},
): HighlightToken[] {
	const unit = new SourceUnit(source, options, 1);
	const { header, end } = parseHeader(source, unit.diagnostics, unit.options.limits);
	const { tokens, trivia } = unit.lex(end);
	const result: HighlightToken[] = [];
	if (header) result.push({ kind: 'header', span: header.span });
	for (const token of tokens) {
		let kind: HighlightKind | null = null;
		switch (token.kind) {
			case 'word':
				if (token.keyword === null) kind = 'identifier';
				else if (TYPE_KEYWORDS.has(token.keyword)) kind = 'type';
				else
					kind =
						EXPRESSION_NAMES.has(token.keyword) && token.keyword !== 'me'
							? 'identifier'
							: 'keyword';
				break;
			case 'number':
			case 'string':
			case 'date':
			case 'directive':
			case 'invalid':
				kind = token.kind;
				break;
			case 'punct':
				kind = OPERATORS.has(token.value) ? 'operator' : 'punctuation';
				break;
		}
		if (kind) result.push({ kind, span: token.span });
	}
	for (const item of trivia)
		result.push({
			kind: item.kind === 'continuation' ? 'continuation' : 'comment',
			span: item.span,
		});
	return result.sort((a, b) => a.span.start.offset - b.span.start.offset);
}
