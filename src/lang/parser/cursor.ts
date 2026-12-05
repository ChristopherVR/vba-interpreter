import type { Statement } from '../ast/statements';
import type { DiagnosticBag, VbaDiagnosticCode } from '../diagnostics';
import type { VbaLangLimits } from '../limits';
import { type SourcePosition, type Span, emptySpanAt } from '../span';
import type { Punctuator, Token, WordToken } from '../tokens';

/** The blocks a statement can be nested in; each accepts its own terminators. */
export type BlockKind = 'if' | 'select' | 'for' | 'do' | 'while' | 'with' | 'procedure';

/** Thrown when nesting passes the limit; caught at the statement that contains it. */
export class NestingLimit extends Error {
	constructor() {
		super('Nesting limit');
		this.name = 'NestingLimit';
	}
}

/** A cursor over the token stream, with the diagnostic bag and the nesting state of the parse. */
export class ParserState {
	index = 0;
	depth = 0;
	/** How many single-line `If` statements enclose the current position (`Else` ends a list). */
	singleLineIf = 0;
	readonly blocks: BlockKind[] = [];
	/** Set by the module parser so block parsing can recurse into statements without a cycle. */
	parseStatement: (p: ParserState) => Statement | null = () => null;

	constructor(
		readonly tokens: Token[],
		readonly diagnostics: DiagnosticBag,
		readonly limits: VbaLangLimits,
	) {}

	get token(): Token {
		return this.peek(0);
	}

	peek(ahead = 1): Token {
		const { tokens } = this;
		return tokens[Math.min(this.index + ahead, tokens.length - 1)] as Token;
	}

	advance(): Token {
		const token = this.token;
		if (token.kind !== 'eof') this.index++;
		return token;
	}

	/** The end of the last consumed token, or the start of the current one at the beginning. */
	get previousEnd(): SourcePosition {
		const previous = this.tokens[this.index - 1];
		return previous ? previous.span.end : this.token.span.start;
	}

	/** The span from `start` to the end of the last consumed token. */
	spanFrom(start: Token | Span): Span {
		const first = 'span' in start ? start.span : start;
		const end = this.previousEnd;
		return { start: first.start, end: end.offset >= first.start.offset ? end : first.start };
	}

	/** Whether the token `ahead` is the plain word `lower` (not bracketed, no type suffix). */
	isWord(lower: string, ahead = 0): boolean {
		const token = this.peek(ahead);
		return (
			token.kind === 'word' && !token.bracketed && token.suffix === null && token.lower === lower
		);
	}

	isPunct(value: Punctuator, ahead = 0): boolean {
		const token = this.peek(ahead);
		return token.kind === 'punct' && token.value === value;
	}

	eatWord(lower: string): WordToken | null {
		if (!this.isWord(lower)) return null;
		return this.advance() as WordToken;
	}

	eatPunct(value: Punctuator): boolean {
		if (!this.isPunct(value)) return false;
		this.advance();
		return true;
	}

	expectWord(lower: string, display: string): boolean {
		if (this.eatWord(lower)) return true;
		this.expected(display);
		return false;
	}

	expectPunct(value: Punctuator): boolean {
		if (this.eatPunct(value)) return true;
		this.expected(value);
		return false;
	}

	/** Reports `Expected: what` at the current token. */
	expected(what: string): void {
		const token = this.token;
		const span =
			token.kind === 'newline' || token.kind === 'eof' ? emptySpanAt(token.span.start) : token.span;
		this.error('expected', `Expected: ${what}`, span);
	}

	error(code: VbaDiagnosticCode, message: string, span: Span): void {
		this.diagnostics.add(code, message, span);
	}

	/** The end of a physical statement list: a line break or the end of the source. */
	atLineEnd(): boolean {
		const { kind } = this.token;
		return kind === 'newline' || kind === 'eof';
	}

	/** The end of a statement: line end, `:`, `Else` inside a single-line `If`, or a shared `Next`. */
	atStatementEnd(): boolean {
		const token = this.token;
		if (token.kind === 'newline' || token.kind === 'eof') return true;
		if (token.kind === 'punct' && token.value === ':') return true;
		if (token.kind === 'word' && token.synthetic) return true;
		return this.singleLineIf > 0 && this.isWord('else');
	}

	/** Skips to the end of the current statement, leaving the separator in place. */
	skipToStatementEnd(): void {
		while (!this.atStatementEnd()) this.advance();
	}

	/** Skips line breaks and `:` separators. */
	skipSeparators(): void {
		for (;;) {
			const token = this.token;
			if (token.kind === 'newline' || (token.kind === 'punct' && token.value === ':')) this.index++;
			else return;
		}
	}

	/** Enters one level of nesting, throwing {@link NestingLimit} past the limit. */
	enter(): void {
		if (++this.depth > this.limits.maxNestingDepth) {
			this.depth--;
			throw new NestingLimit();
		}
	}

	leave(): void {
		this.depth--;
	}
}
