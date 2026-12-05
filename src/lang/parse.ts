import type { ModuleMember } from './ast/declarations';
import type { Expression } from './ast/expressions';
import type { ConditionalValue, ModuleKind, ModuleNode } from './ast/module';
import { constantTable } from './constants';
import { DiagnosticBag, type VbaDiagnostic } from './diagnostics';
import { parseHeader } from './header';
import { lex } from './lexer/lexer';
import { VbaLangLimitError, type VbaLangLimits, resolveLimits } from './limits';
import { NestingLimit, ParserState } from './parser/cursor';
import { parseExpression as parseExpressionTokens } from './parser/expressions';
import { parseModuleMembers } from './parser/module';
import { preprocess } from './preprocess';
import { type SourcePosition, type Span, spanContains } from './span';
import type { Token, Trivia } from './tokens';

export interface ParseOptions {
	/**
	 * Conditional compilation constants, merged over {@link DEFAULT_CONDITIONAL_CONSTANTS}
	 * (names are case-insensitive; `true` is -1).
	 */
	readonly constants?: Readonly<Record<string, ConditionalValue | boolean>>;
	readonly limits?: Partial<VbaLangLimits>;
	/** The module kind when the caller knows it (from the project's `dir` stream); else inferred. */
	readonly moduleKind?: ModuleKind;
	/** The year a date literal without one falls in; defaults to the current year. */
	readonly currentYear?: number;
}

export interface ParseResult {
	readonly module: ModuleNode;
	readonly diagnostics: readonly VbaDiagnostic[];
}

export interface TokenizeResult {
	readonly tokens: readonly Token[];
	readonly trivia: readonly Trivia[];
	readonly diagnostics: readonly VbaDiagnostic[];
}

const START: SourcePosition = { offset: 0, line: 1, column: 1 };

function checkLength(source: string, limits: VbaLangLimits): void {
	if (source.length > limits.maxSourceLength)
		throw new VbaLangLimitError('maxSourceLength', source.length, limits.maxSourceLength);
}

/** Splits source into tokens without the header or conditional compilation, tolerating errors. */
export function tokenize(source: string, options: ParseOptions = {}): TokenizeResult {
	const limits = resolveLimits(options.limits);
	checkLength(source, limits);
	const diagnostics = new DiagnosticBag(limits.maxDiagnostics);
	const { tokens, trivia } = lex(source, {
		start: START,
		limits,
		diagnostics,
		currentYear: options.currentYear ?? new Date().getFullYear(),
	});
	return { tokens, trivia, diagnostics: diagnostics.finish() };
}

function attributeText(members: readonly ModuleMember[], name: string): string | null {
	for (const member of members) {
		if (member.kind !== 'AttributeStatement' || member.name.toLowerCase() !== name) continue;
		const value = member.values[0];
		if (value?.kind === 'StringLiteral') return value.value;
	}
	return null;
}

function inferKind(module: Pick<ModuleNode, 'header' | 'members'>): ModuleKind {
	if (module.header?.block?.type?.startsWith('{')) return 'form';
	if (attributeText(module.members, 'vb_base') !== null) return 'document';
	if (module.header?.isClass) return 'class';
	const classAttributes = new Set([
		'vb_predeclaredid',
		'vb_exposed',
		'vb_creatable',
		'vb_globalnamespace',
	]);
	if (
		module.members.some(
			(m) => m.kind === 'AttributeStatement' && classAttributes.has(m.name.toLowerCase()),
		)
	)
		return 'class';
	return 'standard';
}

/**
 * Parses a VBA module: an exported `.bas`/`.cls`/`.frm` text or a decompressed module stream.
 * Never throws for bad code: problems come back as diagnostics with a partial tree. Throws
 * {@link VbaLangLimitError} only when the source exceeds a hard limit.
 */
export function parseModule(source: string, options: ParseOptions = {}): ParseResult {
	const limits = resolveLimits(options.limits);
	checkLength(source, limits);
	const diagnostics = new DiagnosticBag(limits.maxDiagnostics);
	const { header, end } = parseHeader(source, diagnostics);
	const currentYear = options.currentYear ?? new Date().getFullYear();
	const lexed = lex(source, { start: end, limits, diagnostics, currentYear });
	const constants = constantTable(options.constants);
	const pre = preprocess(lexed.tokens, constants, diagnostics, limits, end);
	const p = new ParserState(pre.tokens, diagnostics, limits);
	const members = parseModuleMembers(p);
	const inactive = (span: Span) =>
		pre.inactiveRanges.some((range) => spanContains(range, span.start.offset));
	const sourceEnd = lexed.tokens.at(-1)?.span.end ?? end;
	const module: ModuleNode = {
		kind: 'Module',
		span: { start: START, end: sourceEnd },
		moduleKind: options.moduleKind ?? inferKind({ header, members }),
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

/** Parses a single expression (a watch, the Immediate window, a form control's formula). */
export function parseExpression(
	source: string,
	options: ParseOptions = {},
): { expression: Expression; diagnostics: readonly VbaDiagnostic[] } {
	const limits = resolveLimits(options.limits);
	checkLength(source, limits);
	const diagnostics = new DiagnosticBag(limits.maxDiagnostics);
	const { tokens } = lex(source, {
		start: START,
		limits,
		diagnostics,
		currentYear: options.currentYear ?? new Date().getFullYear(),
	});
	const p = new ParserState(tokens, diagnostics, limits);
	let expression: Expression;
	try {
		expression = parseExpressionTokens(p);
		if (!p.atLineEnd()) p.expected('end of statement');
		else {
			p.skipSeparators();
			if (p.token.kind !== 'eof') p.expected('end of expression');
		}
	} catch (error) {
		if (!(error instanceof NestingLimit)) throw error;
		diagnostics.add('too-complex', 'Expression too complex', {
			start: START,
			end: tokens.at(-1)?.span.end ?? START,
		});
		expression = { kind: 'InvalidExpression', span: { start: START, end: START } };
	}
	return { expression, diagnostics: diagnostics.finish() };
}
