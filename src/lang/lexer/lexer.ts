import type { DiagnosticBag } from '../diagnostics';
import { keywordOf } from '../keywords';
import { VbaLangLimitError, type VbaLangLimits } from '../limits';
import type { SourcePosition, Span } from '../span';
import type { Punctuator, Token, Trivia } from '../tokens';
import { dateSerial, findDateClose, parseDateText } from './date-literal';
import { type NumberScan, readDecimalNumber, readRadixNumber, readSuffix } from './numbers';
import {
	Scanner,
	isDigit,
	isLineBreak,
	isNamePart,
	isNameStart,
	isSpace,
	restOfLineIsBlank,
} from './scanner';

export interface LexOptions {
	readonly start: SourcePosition;
	readonly limits: VbaLangLimits;
	readonly diagnostics: DiagnosticBag;
	/** The year a date literal without one (`#1/2#`) falls in. */
	readonly currentYear: number;
}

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
const DIRECTIVES = new Set(['if', 'elseif', 'else', 'end', 'const']);
/** Statements whose `#` is a file number, never a date literal. */
const FILE_NUMBER_KEYWORDS = new Set([
	'print',
	'write',
	'input',
	'get',
	'put',
	'seek',
	'close',
	'lock',
	'unlock',
	'as',
	'width',
]);

/** Splits module source into tokens ([MS-VBAL] 3.3), tolerating errors. */
export function lex(source: string, options: LexOptions): LexResult {
	const { limits, diagnostics } = options;
	const scanner = new Scanner(source, options.start);
	const tokens: Token[] = [];
	const trivia: Trivia[] = [];
	let lineStart = true;
	let spaceBefore = false;
	let afterContinuation = false;
	let continuations = 0;
	let last: Token | undefined;

	const span = (start: SourcePosition): Span => ({ start, end: scanner.position() });
	const base = (start: SourcePosition) => {
		const result = {
			text: source.slice(start.offset, scanner.pos),
			span: span(start),
			spaceBefore,
			afterContinuation,
			lineStart,
		};
		return result;
	};
	const push = (token: Token) => {
		if (tokens.length >= limits.maxTokens)
			throw new VbaLangLimitError('maxTokens', tokens.length + 1, limits.maxTokens);
		tokens.push(token);
		last = token;
		lineStart = token.kind === 'newline';
		spaceBefore = false;
		afterContinuation = false;
		if (token.kind === 'newline') continuations = 0;
	};
	/** Consumes the rest of a comment, following line continuations as VBA does. */
	const skipComment = () => {
		for (;;) {
			const end = scanner.lineEnd();
			const line = source.slice(scanner.pos, end);
			scanner.advanceBy(end - scanner.pos);
			if (!/(?:^|\s)_\s*$/.test(line) || !scanner.skipLineBreak()) return;
		}
	};
	const pushNumber = (start: SourcePosition, scan: NumberScan) => {
		scanner.advanceBy(scan.end - scanner.pos);
		if (scan.error) diagnostics.add(scan.error.code, scan.error.message, span(start));
		const { value, bigValue, literalType, radix, suffix, integral } = scan;
		push({ kind: 'number', ...base(start), value, bigValue, literalType, radix, suffix, integral });
	};
	const fileNumberContext = () =>
		last?.kind === 'word' && last.keyword !== null && FILE_NUMBER_KEYWORDS.has(last.keyword);
	const remPosition = () =>
		!last ||
		last.kind === 'newline' ||
		(last.kind === 'punct' && last.value === ':') ||
		(last.kind === 'word' && (last.keyword === 'then' || last.keyword === 'else'));

	for (;;) {
		const ch = scanner.peek();
		const start = scanner.position();
		if (ch === '') {
			if (last && last.kind !== 'newline') push({ kind: 'newline', ...base(start) });
			push({ kind: 'eof', ...base(start) });
			break;
		}
		if (isSpace(ch)) {
			scanner.advance();
			spaceBefore = true;
			continue;
		}
		if (isLineBreak(ch)) {
			scanner.skipLineBreak();
			push({ kind: 'newline', ...base(start), text: source.slice(start.offset, scanner.pos) });
			continue;
		}
		if (ch === '_' && restOfLineIsBlank(source, scanner.pos + 1)) {
			scanner.advanceBy(scanner.lineEnd() - scanner.pos);
			scanner.skipLineBreak();
			trivia.push({
				kind: 'continuation',
				text: source.slice(start.offset, scanner.pos),
				span: span(start),
			});
			if (++continuations === limits.maxLineContinuations + 1)
				diagnostics.add('too-many-line-continuations', 'Too many line continuations', span(start));
			spaceBefore = true;
			afterContinuation = true;
			continue;
		}
		if (ch === "'") {
			skipComment();
			trivia.push({
				kind: 'comment',
				text: source.slice(start.offset, scanner.pos),
				span: span(start),
			});
			continue;
		}
		if (ch === '"') {
			scanner.advance();
			let value = '';
			let closed = false;
			while (scanner.pos < source.length && !isLineBreak(scanner.peek())) {
				const c = scanner.peek();
				scanner.advance();
				if (c === '"') {
					if (scanner.peek() === '"') {
						value += '"';
						scanner.advance();
						continue;
					}
					closed = true;
					break;
				}
				value += c;
			}
			if (!closed) diagnostics.add('unterminated-string', 'Expected: "', span(start));
			push({ kind: 'string', ...base(start), value });
			continue;
		}
		const memberDot =
			ch === '.' &&
			!spaceBefore &&
			(last?.kind === 'word' || (last?.kind === 'punct' && last.value === ')'));
		if (isDigit(ch) || (ch === '.' && isDigit(scanner.peek(1)) && !memberDot)) {
			pushNumber(start, readDecimalNumber(source, scanner.pos));
			continue;
		}
		if (ch === '&') {
			const scan = readRadixNumber(source, scanner.pos);
			if (scan) {
				pushNumber(start, scan);
				continue;
			}
		}
		if (ch === '[') {
			let i = scanner.pos + 1;
			const limit = Math.min(source.length, i + MAX_FOREIGN_NAME + 1);
			while (i < limit && source.charAt(i) !== ']' && !isLineBreak(source.charAt(i))) i++;
			if (source.charAt(i) === ']') {
				const name = source.slice(scanner.pos + 1, i);
				scanner.advanceBy(i + 1 - scanner.pos);
				const suffix = readSuffix(source, scanner.pos, true);
				if (suffix) scanner.advanceBy(1);
				push({
					kind: 'word',
					...base(start),
					name,
					lower: name.toLowerCase(),
					suffix,
					bracketed: true,
					keyword: null,
				});
			} else {
				scanner.advance();
				diagnostics.add('unterminated-identifier', 'Expected: ]', span(start));
				push({ kind: 'invalid', ...base(start) });
			}
			continue;
		}
		if (isNameStart(ch)) {
			let i = scanner.pos + 1;
			while (i < source.length && isNamePart(source.charAt(i))) i++;
			const name = source.slice(scanner.pos, i);
			const lower = name.toLowerCase();
			if (
				lower === 'rem' &&
				(i >= source.length || isSpace(source.charAt(i)) || isLineBreak(source.charAt(i))) &&
				remPosition()
			) {
				skipComment();
				trivia.push({
					kind: 'rem',
					text: source.slice(start.offset, scanner.pos),
					span: span(start),
				});
				continue;
			}
			scanner.advanceBy(i - scanner.pos);
			const suffix = readSuffix(source, scanner.pos, true);
			if (suffix) scanner.advanceBy(1);
			push({
				kind: 'word',
				...base(start),
				name,
				lower,
				suffix,
				bracketed: false,
				keyword: suffix ? null : (keywordOf(lower) ?? null),
			});
			continue;
		}
		if (ch === '#') {
			if (lineStart) {
				const match = /^#[ \t]*([A-Za-z]+)/.exec(source.slice(scanner.pos, scanner.pos + 16));
				const word = match?.[1]?.toLowerCase();
				if (
					match &&
					word &&
					DIRECTIVES.has(word) &&
					!isNamePart(source.charAt(scanner.pos + match[0].length))
				) {
					scanner.advanceBy(match[0].length);
					push({
						kind: 'directive',
						...base(start),
						directive: word as 'if' | 'elseif' | 'else' | 'end' | 'const',
					});
					continue;
				}
			}
			if (!fileNumberContext()) {
				const close = findDateClose(source, scanner.pos);
				if (close > 0) {
					const parts = parseDateText(source.slice(scanner.pos + 1, close), options.currentYear);
					if (parts) {
						scanner.advanceBy(close + 1 - scanner.pos);
						push({ kind: 'date', ...base(start), value: dateSerial(parts), parts });
						continue;
					}
				}
			}
		}
		const pair = TWO_CHAR[source.slice(scanner.pos, scanner.pos + 2)];
		if (pair) {
			scanner.advanceBy(2);
			push({ kind: 'punct', ...base(start), value: pair });
			continue;
		}
		if (ONE_CHAR.has(ch)) {
			scanner.advance();
			push({ kind: 'punct', ...base(start), value: ch as Punctuator });
			continue;
		}
		const code = source.codePointAt(scanner.pos) ?? 0;
		scanner.advanceBy(code > 0xffff ? 2 : 1);
		diagnostics.add('invalid-character', 'Invalid character', span(start));
		push({ kind: 'invalid', ...base(start) });
	}
	return { tokens, trivia };
}
