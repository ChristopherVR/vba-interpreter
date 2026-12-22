import type { DiagnosticBag, VbaDiagnosticCode } from '../diagnostics';
import { keywordOf } from '../keywords';
import type { ResolvedLexicalOptions } from '../options';
import type { SourcePosition } from '../span';
import type { Token, Trivia } from '../tokens';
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
import { scanDirective, scanPunctuator } from './symbols';
import { readSuffix } from './suffix';
import { type TokenBody, TokenWriter } from './token-writer';

export interface LexResult {
	readonly tokens: Token[];
	readonly trivia: Trivia[];
}

/** The longest foreign name (`[...]`) the lexer looks for a closing bracket in. */
const MAX_FOREIGN_NAME = 255;

/**
 * Splits module source into tokens ([MS-VBAL] 3.3), tolerating errors: every problem becomes a
 * diagnostic and the scan goes on. One instance reads one source once.
 */
export class Lexer {
	readonly #scanner: Scanner;
	readonly #dates: DateLiteralReader;
	readonly #context = new StatementContext();
	readonly #out: TokenWriter;

	constructor(
		private readonly source: string,
		start: SourcePosition,
		private readonly options: ResolvedLexicalOptions,
		private readonly diagnostics: DiagnosticBag,
	) {
		this.#scanner = new Scanner(source, start);
		this.#dates = new DateLiteralReader(options.dates);
		this.#out = new TokenWriter(source, this.#scanner, options.limits.maxTokens, (token) =>
			this.#context.observe(token),
		);
	}

	run(): LexResult {
		while (this.#step());
		return { tokens: this.#out.tokens, trivia: this.#out.trivia };
	}

	/** Reads one token or piece of trivia; false at the end of the source. */
	#step(): boolean {
		const scanner = this.#scanner;
		const ch = scanner.peek();
		const start = scanner.position();
		if (ch === '') {
			if (this.#out.last && this.#out.last.kind !== 'newline')
				this.#push(start, { kind: 'newline' });
			this.#push(start, { kind: 'eof' });
			return false;
		}
		if (isSpace(ch)) {
			scanner.advance();
			this.#out.spaceBefore = true;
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

	#push(start: SourcePosition, body: TokenBody): void {
		this.#out.push(start, body);
	}

	#report(code: VbaDiagnosticCode, message: string, start: SourcePosition): void {
		this.diagnostics.add(code, message, this.#out.span(start));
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
		this.#out.addTrivia('continuation', start);
		if (++this.#out.continuations === this.options.limits.maxLineContinuations + 1)
			this.#report('too-many-line-continuations', 'Too many line continuations', start);
		this.#out.spaceBefore = true;
		this.#out.afterContinuation = true;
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
		this.#out.addTrivia(kind, start);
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
		const last = this.#out.last;
		return (
			!this.#out.spaceBefore &&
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
		if (source.startsWith('&(', scanner.pos) && this.#context.takesLongSuffix(lower)) suffix = '&';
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
		const directive = this.#out.lineStart ? scanDirective(source, scanner.pos) : null;
		if (directive) {
			scanner.advanceBy(directive.length);
			this.#push(start, { kind: 'directive', directive: directive.directive });
			return true;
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
		const punctuator = scanPunctuator(this.source, scanner.pos);
		if (punctuator) {
			scanner.advanceBy(punctuator.length);
			this.#push(start, { kind: 'punct', value: punctuator.value });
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
