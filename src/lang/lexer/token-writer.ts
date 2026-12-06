// Where the lexer's output goes: each token stamped with its text, span and the layout facts the
// parser and the editor need (whitespace before it, a line continuation before it, the start of a
// logical line), the trivia (comments, continuations), and the token limit.
import { VbaLangLimitError } from '../limits';
import type { SourcePosition, Span } from '../span';
import type { Token, Trivia } from '../tokens';
import type { Scanner } from './scanner';

/** A token without the fields every token shares, which `push` fills in. */
export type TokenBody = { readonly kind: Token['kind'] } & Record<string, unknown>;

export class TokenWriter {
	readonly tokens: Token[] = [];
	readonly trivia: Trivia[] = [];
	/** Whether whitespace (or a line continuation) comes before the next token. */
	spaceBefore = false;
	/** Whether a line continuation comes before the next token. */
	afterContinuation = false;
	/** Whether the next token starts a logical line. */
	lineStart = true;
	/** The line continuations in the current logical line. */
	continuations = 0;
	/** The last token written. */
	last: Token | null = null;

	constructor(
		private readonly source: string,
		private readonly scanner: Scanner,
		private readonly maxTokens: number,
		/** Sees every token as it is written (the statement context the lexer keeps). */
		private readonly observe: (token: Token) => void,
	) {}

	/** The span from `start` to where the scanner stands. */
	span(start: SourcePosition): Span {
		return { start, end: this.scanner.position() };
	}

	/** Writes the token from `start` to where the scanner stands. */
	push(start: SourcePosition, body: TokenBody): void {
		if (this.tokens.length >= this.maxTokens)
			throw new VbaLangLimitError('maxTokens', this.tokens.length + 1, this.maxTokens);
		const token = {
			...body,
			text: this.source.slice(start.offset, this.scanner.pos),
			span: this.span(start),
			spaceBefore: this.spaceBefore,
			afterContinuation: this.afterContinuation,
			lineStart: this.lineStart,
		} as Token;
		this.tokens.push(token);
		this.observe(token);
		this.last = token;
		this.lineStart = token.kind === 'newline';
		this.spaceBefore = false;
		this.afterContinuation = false;
		if (token.kind === 'newline') this.continuations = 0;
	}

	/** Records the trivia from `start` to where the scanner stands. */
	addTrivia(kind: Trivia['kind'], start: SourcePosition): void {
		const text = this.source.slice(start.offset, this.scanner.pos);
		this.trivia.push({ kind, text, span: this.span(start) });
	}
}
