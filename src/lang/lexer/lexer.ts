import type { DiagnosticBag, VbaDiagnosticCode } from '../diagnostics';
import { keywordOf } from '../keywords';
import { VbaLangLimitError } from '../limits';
import type { ResolvedLexicalOptions } from '../options';
import type { SourcePosition, Span } from '../span';
import type { DirectiveToken, Punctuator, Token, Trivia } from '../tokens';
import { dateSerial } from './calendar';
import { DateLiteralReader, findDateClose } from './date-literal';
import { LITERAL_SYNTAX_ERROR, typeNumberLiteral } from './literal-types';
import { type NumberText, scanDecimalNumber, scanRadixNumber } from './numbers';
import {
	Scanner,
	isDigit,
	isLineBreak,
	isNamePart,
	isNameStart,
	isSpace,
	restOfLineIsBlank,
} from './scanner';
import { StatementContext } from './statement-context';
import { readSuffix } from './suffix';

export interface LexResult {
	readonly tokens: Token[];
	readonly trivia: Trivia[];
}

/** The longest foreign name (`[...]`) the lexer looks for a closing bracket in. */
const MAX_FOREIGN_NAME = 255;

const TWO_CHAR: Readonly<Record<string, Punctuator>> = {
	':=': ':=',
	'<>': '<>',
	'<=': '<=',
	'>=': '>=',
	'=<': '<=',
	'=>': '>=',
	'><': '<>',
};
const ONE_CHAR = new Set('(),;:.!#=<>+-*/\\^&');
const DIRECTIVES: Readonly<Record<string, DirectiveToken['directive']>> = {
	if: 'if',
	elseif: 'elseif',
	else: 'else',
	end: 'end',
	endif: 'endif',
	const: 'const',
};

/** A token without the fields every token shares, which `#push` fills in. */
type TokenBody = { readonly kind: Token['kind'] } & Record<string, unknown>;

/**
 * Splits module source into tokens ([MS-VBAL] 3.3), tolerating errors: every problem becomes a
 * diagnostic and the scan goes on. One instance reads one source once.
 */
export class Lexer {
	readonly #scanner: Scanner;
	readonly #dates: DateLiteralReader;
	readonly #context = new StatementContext();
	readonly #tokens: Token[] = [];
	readonly #trivia: Trivia[] = [];
	#spaceBefore = false;
	#afterContinuation = false;
	#lineStart = true;
	#continuations = 0;
	#last: Token | null = null;

	constructor(
		private readonly source: string,
		start: SourcePosition,
		private readonly options: ResolvedLexicalOptions,
		private readonly diagnostics: DiagnosticBag,
	) {
		this.#scanner = new Scanner(source, start);
		this.#dates = new DateLiteralReader(options.dates);
	}

	run(): LexResult {
		while (this.#step());
		return { tokens: this.#tokens, trivia: this.#trivia };
	}

	/** Reads one token or piece of trivia; false at the end of the source. */
	#step(): boolean {
		const scanner = this.#scanner;
		const ch = scanner.peek();
		const start = scanner.position();
		if (ch === '') {
			if (this.#last && this.#last.kind !== 'newline') this.#push(start, { kind: 'newline' });
			this.#push(start, { kind: 'eof' });
			return false;
		}
		if (isSpace(ch)) {
			scanner.advance();
			this.#spaceBefore = true;
		} else if (isLineBreak(ch)) {
			scanner.skipLineBreak();
			this.#push(start, { kind: 'newline' });
		} else if (ch === '_' && this.#continuationHere()) this.#readContinuation(start);
		else if (ch === "'") this.#readComment(start, 'comment');
		else if (ch === '"') this.#readString(start);
		else if (isDigit(ch) || (ch === '.' && isDigit(scanner.peek(1)) && !this.#memberDot()))
			this.#readNumber(start, scanDecimalNumber(this.source, scanner.pos));
		else if (!this.#readRadixNumber(start)) {
			if (ch === '[') this.#readForeignName(start);
			else if (isNameStart(ch)) this.#readName(start);
			else if (ch !== '#' || !this.#readHash(start)) this.#readPunctuation(start);
		}
		return true;
	}

	#span(start: SourcePosition): Span {
		return { start, end: this.#scanner.position() };
	}

	#push(start: SourcePosition, body: TokenBody): void {
		const { maxTokens } = this.options.limits;
		if (this.#tokens.length >= maxTokens)
			throw new VbaLangLimitError('maxTokens', this.#tokens.length + 1, maxTokens);
		const token = {
			...body,
			text: this.source.slice(start.offset, this.#scanner.pos),
			span: this.#span(start),
			spaceBefore: this.#spaceBefore,
			afterContinuation: this.#afterContinuation,
			lineStart: this.#lineStart,
		} as Token;
		this.#tokens.push(token);
		this.#context.observe(token);
		this.#last = token;
		this.#lineStart = token.kind === 'newline';
		this.#spaceBefore = false;
		this.#afterContinuation = false;
		if (token.kind === 'newline') this.#continuations = 0;
	}

	#report(code: VbaDiagnosticCode, message: string, start: SourcePosition): void {
		this.diagnostics.add(code, message, this.#span(start));
	}

	/** A `_` continues the line only after whitespace and before the end of the physical line. */
	#continuationHere(): boolean {
		const { pos } = this.#scanner;
		const before = this.source.charAt(pos - 1);
		return (
			(before === '' || isSpace(before) || isLineBreak(before)) &&
			restOfLineIsBlank(this.source, pos + 1)
		);
	}

	#readContinuation(start: SourcePosition): void {
		const scanner = this.#scanner;
		scanner.advanceBy(scanner.lineEnd() - scanner.pos);
		scanner.skipLineBreak();
		this.#addTrivia('continuation', start);
		if (++this.#continuations === this.options.limits.maxLineContinuations + 1)
			this.#report('too-many-line-continuations', 'Too many line continuations', start);
		this.#spaceBefore = true;
		this.#afterContinuation = true;
	}

	/** Consumes a comment to its end, following line continuations as VBA does. */
	#readComment(start: SourcePosition, kind: 'comment' | 'rem'): void {
		const scanner = this.#scanner;
		for (;;) {
			const end = scanner.lineEnd();
			const line = this.source.slice(scanner.pos, end);
			scanner.advanceBy(end - scanner.pos);
			if (!/(?:^|\s)_\s*$/.test(line) || !scanner.skipLineBreak()) break;
		}
		this.#addTrivia(kind, start);
	}

	#addTrivia(kind: Trivia['kind'], start: SourcePosition): void {
		const text = this.source.slice(start.offset, this.#scanner.pos);
		this.#trivia.push({ kind, text, span: this.#span(start) });
	}

	#readString(start: SourcePosition): void {
		const scanner = this.#scanner;
		scanner.advance();
		let value = '';
		let closed = false;
		while (scanner.pos < this.source.length && !isLineBreak(scanner.peek())) {
			const c = scanner.peek();
			scanner.advance();
			if (c === '"') {
				if (scanner.peek() !== '"') {
					closed = true;
					break;
				}
				scanner.advance();
			}
			value += c;
		}
		if (!closed) this.#report('unterminated-string', 'Expected: "', start);
		this.#push(start, { kind: 'string', value });
	}

	/** A `.` right after a name or `)` is member access, so `a.5` is not the number `.5`. */
	#memberDot(): boolean {
		const last = this.#last;
		return (
			!this.#spaceBefore &&
			(last?.kind === 'word' || (last?.kind === 'punct' && last.value === ')'))
		);
	}

	#readRadixNumber(start: SourcePosition): boolean {
		if (this.#scanner.peek() !== '&') return false;
		const text = scanRadixNumber(this.source, this.#scanner.pos);
		if (text) this.#readNumber(start, text);
		return text !== null;
	}

	#readNumber(start: SourcePosition, text: NumberText): void {
		this.#scanner.advanceBy(text.end - this.#scanner.pos);
		const typed = typeNumberLiteral(text);
		if (typed.error) this.#report(typed.error, LITERAL_SYNTAX_ERROR, start);
		const { value, bigValue, exact, literalType, radix, suffix, integral } = typed;
		this.#push(start, {
			kind: 'number',
			value,
			bigValue,
			exact,
			literalType,
			radix,
			suffix,
			integral,
		});
	}

	#readForeignName(start: SourcePosition): void {
		const scanner = this.#scanner;
		const { source } = this;
		let i = scanner.pos + 1;
		const limit = Math.min(source.length, i + MAX_FOREIGN_NAME + 1);
		while (i < limit && source.charAt(i) !== ']' && !isLineBreak(source.charAt(i))) i++;
		if (source.charAt(i) !== ']') {
			scanner.advance();
			this.#report('unterminated-identifier', 'Expected: ]', start);
			this.#push(start, { kind: 'invalid' });
			return;
		}
		const name = source.slice(scanner.pos + 1, i);
		scanner.advanceBy(i + 1 - scanner.pos);
		const suffix = readSuffix(source, scanner.pos);
		if (suffix) scanner.advance();
		const lower = name.toLowerCase();
		this.#push(start, { kind: 'word', name, lower, suffix, bracketed: true, keyword: null });
	}

	#readName(start: SourcePosition): void {
		const scanner = this.#scanner;
		const { source } = this;
		let i = scanner.pos + 1;
		while (i < source.length && isNamePart(source.charAt(i))) i++;
		const name = source.slice(scanner.pos, i);
		const lower = name.toLowerCase();
		const after = source.charAt(i);
		if (
			lower === 'rem' &&
			(after === '' || isSpace(after) || isLineBreak(after)) &&
			this.#context.atStatementStart
		) {
			this.#readComment(start, 'rem');
			return;
		}
		scanner.advanceBy(i - scanner.pos);
		const keyword = keywordOf(lower) ?? null;
		let suffix = readSuffix(source, scanner.pos);
		// `Print#1, x`: the `#` starts the file number.
		if (suffix === '#' && keyword !== null && this.#context.keywordTakesFileNumber(lower))
			suffix = null;
		if (suffix) scanner.advance();
		this.#push(start, {
			kind: 'word',
			name,
			lower,
			suffix,
			bracketed: false,
			keyword: suffix ? null : keyword,
		});
	}

	/**
	 * Reads a `#` that starts a directive or a date literal; false leaves it to be punctuation (a
	 * file number, or a stray `#` the parser reports). A closed `#...#` that is not a valid date
	 * is a Syntax error, as in VBA (`#2/29/2001#`).
	 */
	#readHash(start: SourcePosition): boolean {
		const scanner = this.#scanner;
		const { source } = this;
		if (this.#lineStart) {
			const match = /^#[ \t]*([A-Za-z]+)/.exec(source.slice(scanner.pos, scanner.pos + 16));
			const directive = match?.[1] ? DIRECTIVES[match[1].toLowerCase()] : undefined;
			if (match && directive && !isNamePart(source.charAt(scanner.pos + match[0].length))) {
				scanner.advanceBy(match[0].length);
				this.#push(start, { kind: 'directive', directive });
				return true;
			}
		}
		if (this.#context.fileNumberAllowed()) return false;
		const close = findDateClose(source, scanner.pos);
		if (close < 0) return false;
		const parts = this.#dates.read(source.slice(scanner.pos + 1, close));
		scanner.advanceBy(close + 1 - scanner.pos);
		if (parts) this.#push(start, { kind: 'date', value: dateSerial(parts), parts });
		else {
			this.#report('invalid-date', 'Syntax error', start);
			this.#push(start, { kind: 'invalid' });
		}
		return true;
	}

	#readPunctuation(start: SourcePosition): void {
		const scanner = this.#scanner;
		const pair = TWO_CHAR[this.source.slice(scanner.pos, scanner.pos + 2)];
		const ch = scanner.peek();
		if (pair) {
			scanner.advanceBy(2);
			this.#push(start, { kind: 'punct', value: pair });
		} else if (ONE_CHAR.has(ch)) {
			scanner.advance();
			this.#push(start, { kind: 'punct', value: ch as Punctuator });
		} else {
			const code = this.source.codePointAt(scanner.pos) ?? 0;
			scanner.advanceBy(code > 0xffff ? 2 : 1);
			this.#report('invalid-character', 'Invalid character', start);
			this.#push(start, { kind: 'invalid' });
		}
	}
}

/** Lexes `source` from `start` (after a module header, or the beginning). */
export function lex(
	source: string,
	start: SourcePosition,
	options: ResolvedLexicalOptions,
	diagnostics: DiagnosticBag,
): LexResult {
	return new Lexer(source, start, options, diagnostics).run();
}
