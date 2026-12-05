import type { Span } from './span';

/** A type-declaration character after a name or number literal ([MS-VBAL] 3.3.5.3). */
export type TypeSuffix = '%' | '&' | '^' | '!' | '#' | '@' | '$';

/** The declared type of a number literal ([MS-VBAL] 3.3.2). */
export type NumberLiteralType = 'Integer' | 'Long' | 'LongLong' | 'Single' | 'Double' | 'Currency';

/** Punctuation and operators. `=<`, `=>` and `><` are lexed as `<=`, `>=` and `<>`. */
export type Punctuator =
	| '('
	| ')'
	| ','
	| ';'
	| ':'
	| ':='
	| '.'
	| '!'
	| '#'
	| '='
	| '<>'
	| '<'
	| '>'
	| '<='
	| '>='
	| '+'
	| '-'
	| '*'
	| '/'
	| '\\'
	| '^'
	| '&';

/** The parts of a date literal, before conversion to a serial. */
export interface DateParts {
	readonly year: number;
	readonly month: number;
	readonly day: number;
	readonly hour: number;
	readonly minute: number;
	readonly second: number;
	/** Whether the literal names a date, a time, or both. */
	readonly hasDate: boolean;
	readonly hasTime: boolean;
}

interface TokenBase {
	/** The exact source text of the token. */
	readonly text: string;
	readonly span: Span;
	/** Whether whitespace (or a line continuation) separates it from the previous token. */
	readonly spaceBefore: boolean;
	/** Whether a line continuation is part of that whitespace. */
	readonly afterContinuation: boolean;
	/** Whether it is the first token of a logical line. */
	readonly lineStart: boolean;
}

export interface WordToken extends TokenBase {
	readonly kind: 'word';
	/** The name without brackets or type suffix, as written. */
	readonly name: string;
	/** `name` lower-cased, for case-insensitive comparison. */
	readonly lower: string;
	readonly suffix: TypeSuffix | null;
	/** A foreign name written in brackets, `[My Name]`: never a keyword. */
	readonly bracketed: boolean;
	/** The reserved word it is (lower-cased), unless bracketed or suffixed. */
	readonly keyword: string | null;
	/** Set on the `Next` the parser makes from the comma of `Next i, j`. */
	readonly synthetic?: true;
}

export interface NumberToken extends TokenBase {
	readonly kind: 'number';
	readonly value: number;
	/** The exact value of a LongLong literal outside the safe integer range, in decimal. */
	readonly bigValue: string | null;
	readonly literalType: NumberLiteralType;
	readonly radix: 8 | 10 | 16;
	readonly suffix: TypeSuffix | null;
	/** Whether it is written as a whole number (no point, no exponent). */
	readonly integral: boolean;
}

export interface StringToken extends TokenBase {
	readonly kind: 'string';
	readonly value: string;
}

export interface DateToken extends TokenBase {
	readonly kind: 'date';
	/** The OLE Automation date serial (days since 1899-12-30, time as the fraction). */
	readonly value: number;
	readonly parts: DateParts;
}

export interface PunctToken extends TokenBase {
	readonly kind: 'punct';
	readonly value: Punctuator;
}

/** The end of a logical line. Continued lines do not produce one. */
export interface NewlineToken extends TokenBase {
	readonly kind: 'newline';
}

/** `#If`, `#ElseIf`, `#Else`, `#End`, `#Const` at the start of a logical line. */
export interface DirectiveToken extends TokenBase {
	readonly kind: 'directive';
	readonly directive: 'if' | 'elseif' | 'else' | 'end' | 'const';
}

export interface InvalidToken extends TokenBase {
	readonly kind: 'invalid';
}

export interface EofToken extends TokenBase {
	readonly kind: 'eof';
}

export type Token =
	| WordToken
	| NumberToken
	| StringToken
	| DateToken
	| PunctToken
	| NewlineToken
	| DirectiveToken
	| InvalidToken
	| EofToken;

/** Source text the parser skips but an editor shows: comments and line continuations. */
export interface Trivia {
	readonly kind: 'comment' | 'rem' | 'continuation';
	readonly text: string;
	readonly span: Span;
}
