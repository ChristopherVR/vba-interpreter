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

/** A saved cursor position, to try a reading and go back. */
export interface CursorMark {
	readonly index: number;
	readonly pending: WordToken | null;
	readonly last: Token | null;
	readonly consumed: number;
	readonly diagnostics: number;
}

/**
 * A cursor over the token stream, with the diagnostic bag and the nesting state of one parse.
 * The token list is never changed: the shared `Next` of `Next j, i` is held as a pending token
 * that is read once before the current one.
 */
export class TokenCursor {
	#index = 0;
	#pending: WordToken | null = null;
	#last: Token | null = null;
	#consumed = 0;
	#stalls = 0;
	/** The current nesting depth (see {@link VbaLangLimits.maxNestingDepth}). */
	depth = 0;
	/** How many single-line `If` statements enclose the current position (`Else` ends a list). */
	singleLineIf = 0;
	readonly blocks: BlockKind[] = [];
	/** Plain Basic, another dialect: the editor's stricter VBA rules do not apply to it. */
	basic = false;
	/** Whether a statement has ended on the current logical line (a label does not count). */
	statementOnLine = false;
	/** How many lines have ended before the cursor (a continued line is one). */
	lines = 0;
	/** How many `:` came before the statement or the end of the block at the cursor. */
	colons = 0;

	constructor(
		private readonly tokens: readonly Token[],
		readonly diagnostics: DiagnosticBag,
		readonly limits: VbaLangLimits,
	) {}

	get token(): Token {
		return this.peek(0);
	}

	/** The token `ahead` places on (0 is the current token); the last token is `eof`. */
	peek(ahead: number): Token {
		let offset = ahead;
		if (this.#pending) {
			if (offset === 0) return this.#pending;
			offset--;
		}
		return this.tokens[Math.min(this.#index + offset, this.tokens.length - 1)] as Token;
	}

	/** How many tokens have been consumed: it only grows, so loops can check their progress. */
	get consumed(): number {
		return this.#consumed;
	}

	/** How many times a parse loop made no progress and the cursor had to skip a token. */
	get stalls(): number {
		return this.#stalls;
	}

	/** Consumes the current token. The end of the tokens is never consumed. */
	advance(): Token {
		const token = this.token;
		if (this.#pending) this.#pending = null;
		else if (token.kind === 'eof') return token;
		else this.#index++;
		this.#consumed++;
		this.#last = token;
		if (token.kind === 'newline') {
			this.statementOnLine = false;
			this.lines++;
		}
		return token;
	}

	/** Makes `token` the next token read, before the current one; the token list is unchanged. */
	readNext(token: WordToken): void {
		this.#pending = token;
	}

	mark(): CursorMark {
		return {
			index: this.#index,
			pending: this.#pending,
			last: this.#last,
			consumed: this.#consumed,
			diagnostics: this.diagnostics.items.length,
		};
	}

	/** Goes back to `mark`, dropping the diagnostics reported since. */
	reset(mark: CursorMark): void {
		this.#index = mark.index;
		this.#pending = mark.pending;
		this.#last = mark.last;
		this.#consumed = mark.consumed;
		this.diagnostics.items.length = mark.diagnostics;
	}

	/** The end of the last consumed token, or the start of the current one at the beginning. */
	get previousEnd(): SourcePosition {
		return this.#last ? this.#last.span.end : this.token.span.start;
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
		return this.isWord(lower) ? (this.advance() as WordToken) : null;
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
		if (this.atLineEnd() || token === this.#pending) return true;
		if (token.kind === 'punct' && token.value === ':') return true;
		return this.singleLineIf > 0 && this.isWord('else');
	}

	/**
	 * Whether the last consumed token was a line break or `:`: a block statement that ran into an
	 * enclosing terminator (`If` without `End If` before `Next`) already crossed its statement end.
	 */
	afterSeparator(): boolean {
		const last = this.#last;
		return (
			last !== null && (last.kind === 'newline' || (last.kind === 'punct' && last.value === ':'))
		);
	}

	/** Skips to the end of the current statement, leaving the separator in place. */
	skipToStatementEnd(): void {
		while (!this.atStatementEnd()) this.advance();
	}

	/**
	 * Skips a statement that cannot be parsed: consumes the current token (unless it ends the
	 * line), then the rest of the statement. Every recovery uses it, so a loop that recovers
	 * always moves on.
	 */
	skipStatement(): void {
		if (!this.atLineEnd()) this.advance();
		this.skipToStatementEnd();
	}

	/** Skips line breaks and `:` separators. */
	skipSeparators(): void {
		this.colons = 0;
		while (this.token.kind === 'newline' || this.isPunct(':')) {
			if (this.token.kind !== 'newline') this.colons++;
			this.advance();
		}
	}

	/**
	 * Reports the statement at the current token when another one precedes it on its line: `Else` and
	 * `ElseIf` of a block `If`, and procedure headers, start their line (`End If` may follow a `:`).
	 */
	checkFirstOnLine(): void {
		if (this.statementOnLine && !this.basic)
			this.error('unexpected', 'Must be first statement on the line', this.token.span);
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

	/** Runs `parse` one nesting level deeper. */
	nested<T>(parse: () => T): T {
		this.enter();
		try {
			return parse();
		} finally {
			this.leave();
		}
	}

	/** A progress guard for one parse loop. */
	loop(): ParseLoop {
		return new ParseLoop(this);
	}

	/**
	 * Called by a {@link ParseLoop} whose last iteration consumed nothing: reports the token and
	 * skips it. Returns false at the end of the tokens, where the loop must stop.
	 */
	recoverStall(): boolean {
		this.#stalls++;
		if (this.token.kind === 'eof') return false;
		this.error('unexpected', 'Syntax error', this.token.span);
		this.advance();
		return true;
	}
}

/**
 * Guarantees that a parse loop moves: each iteration must consume a token. Every parser loop
 * checks `continues()` at its head; a stalled loop skips one token (reported) instead of spinning,
 * so no input can hang the parser, and `TokenCursor.stalls` lets the tests prove it never has to.
 */
export class ParseLoop {
	#last = -1;

	constructor(private readonly cursor: TokenCursor) {}

	continues(): boolean {
		if (this.cursor.consumed === this.#last && !this.cursor.recoverStall()) return false;
		this.#last = this.cursor.consumed;
		return true;
	}
}
