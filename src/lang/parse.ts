import type { Expression } from './ast/expressions';
import type { ModuleNode } from './ast/module';
import { constantTable } from './constants';
import type { VbaDiagnostic } from './diagnostics';
import { parseHeader } from './header';
import type { LexicalOptions, ParseOptions } from './options';
import { attributeText, inferModuleKind } from './module-kind';
import { NestingLimit } from './parser/cursor';
import { Parser } from './parser/parser';
import { Preprocessor } from './preprocess/preprocessor';
import { checkSourceLimits } from './source-limits';
import { SOURCE_START, SourceUnit } from './source-unit';
import { type Span, spanContains } from './span';
import type { Token, Trivia } from './tokens';

export type { DateFieldOrder, DateLiteralOptions, LexicalOptions, ParseOptions } from './options';

/** What `parseModule` returns. */
export interface ParseResult {
	/** The module's tree. Partial when the source has errors. */
	readonly module: ModuleNode;
	/** Problems found, except those inside inactive `#If` branches. */
	readonly diagnostics: readonly VbaDiagnostic[];
}

/** What `tokenize` returns. */
export interface TokenizeResult {
	/** The tokens in source order, ending with an `eof` token. */
	readonly tokens: readonly Token[];
	/** Comments and line continuations, in source order. */
	readonly trivia: readonly Trivia[];
	/** Lexical problems found. */
	readonly diagnostics: readonly VbaDiagnostic[];
}

/** Splits source into tokens without the header or conditional compilation, tolerating errors. */
export function tokenize(source: string, options: LexicalOptions = {}): TokenizeResult {
	const unit = new SourceUnit(source, options);
	const { tokens, trivia } = unit.lex();
	return { tokens, trivia, diagnostics: unit.diagnostics.finish() };
}

/**
 * Parses a VBA module: an exported `.bas`/`.cls`/`.frm` text or a decompressed module stream.
 * Never throws for bad code: problems come back as diagnostics with a partial tree. Throws
 * {@link VbaLangLimitError} only when the source exceeds a hard limit.
 */
export function parseModule(source: string, options: ParseOptions = {}): ParseResult {
	const unit = new SourceUnit(source, options);
	const { diagnostics } = unit;
	const { limits } = unit.options;
	const { header, end } = parseHeader(source, diagnostics, limits);
	const basic = options.basic === true;
	// Skip a leading BOM without changing any source coordinates.
	const start =
		basic && end.offset === 0 && source.startsWith('\ufeff')
			? { offset: 1, line: 1, column: 2 }
			: end;
	const lexed = unit.lex(start);
	const constants = constantTable(options.constants);
	const pre = new Preprocessor(constants, diagnostics, limits).run(lexed.tokens, end);
	const directive = basic ? pre.directives[0] : undefined;
	if (directive)
		diagnostics.add(
			'conditional-compilation',
			'Conditional compilation is unavailable in plain Basic',
			directive.span,
		);
	if (!basic) checkSourceLimits(source, end, pre.tokens, diagnostics);
	const parser = new Parser(pre.tokens, diagnostics, limits).module;
	const members = directive ? [] : parser.parseMembers(basic);
	const inactive = (span: Span) =>
		pre.inactiveRanges.some((range) => spanContains(range, span.start.offset));
	const module: ModuleNode = {
		kind: 'Module',
		span: { start: SOURCE_START, end: lexed.tokens.at(-1)?.span.end ?? end },
		...(parser.compatible ? { basicCompatible: true } : {}),
		moduleKind: options.moduleKind ?? inferModuleKind({ header, members }),
		name: attributeText(members, 'vb_name'),
		header,
		members,
		trivia: lexed.trivia.filter((item) => !inactive(item.span)),
		directives: pre.directives,
		inactiveRanges: pre.inactiveRanges,
	};
	const kept = diagnostics.finish().filter((diagnostic) => !inactive(diagnostic.span));
	return { module, diagnostics: kept };
}

/**
 * Parses a single expression (a watch, the Immediate window, a form control's formula). Returns
 * the expression and the problems found; text after the expression is reported as an error.
 */
export function parseExpression(
	source: string,
	options: LexicalOptions = {},
): { expression: Expression; diagnostics: readonly VbaDiagnostic[] } {
	const unit = new SourceUnit(source, options);
	const { tokens } = unit.lex();
	const parser = new Parser(tokens, unit.diagnostics, unit.options.limits);
	const p = parser.cursor;
	let expression: Expression;
	try {
		expression = parser.expressions.parse();
		if (!p.atLineEnd()) p.expected('end of statement');
		else {
			p.skipSeparators();
			if (p.token.kind !== 'eof') p.expected('end of expression');
		}
	} catch (error) {
		if (!(error instanceof NestingLimit)) throw error;
		const span = { start: SOURCE_START, end: tokens.at(-1)?.span.end ?? SOURCE_START };
		unit.diagnostics.add('too-complex', 'Expression too complex', span);
		expression = { kind: 'InvalidExpression', span: { start: SOURCE_START, end: SOURCE_START } };
	}
	return { expression, diagnostics: unit.diagnostics.finish() };
}
