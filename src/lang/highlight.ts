import { DiagnosticBag } from './diagnostics';
import { parseHeader } from './header';
import { EXPRESSION_NAMES, TYPE_KEYWORDS } from './keywords';
import { lex } from './lexer/lexer';
import { VbaLangLimitError, type VbaLangLimits, resolveLimits } from './limits';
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

export interface HighlightOptions {
	readonly limits?: Partial<VbaLangLimits>;
	readonly currentYear?: number;
}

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
	const limits = resolveLimits(options.limits);
	if (source.length > limits.maxSourceLength)
		throw new VbaLangLimitError('maxSourceLength', source.length, limits.maxSourceLength);
	const diagnostics = new DiagnosticBag(1);
	const { header, end } = parseHeader(source, diagnostics);
	const { tokens, trivia } = lex(source, {
		start: end,
		limits,
		diagnostics,
		currentYear: options.currentYear ?? new Date().getFullYear(),
	});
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
