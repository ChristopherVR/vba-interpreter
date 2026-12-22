import type { Token } from '../tokens';

/** Statements whose `#` (right after the keyword) is a file number, never a date literal. */
const FILE_STATEMENTS: ReadonlySet<string> = new Set([
	'print',
	'write',
	'input',
	'get',
	'put',
	'seek',
	'close',
	'lock',
	'unlock',
	'width',
]);

/** Functions whose second argument may be written `#n`: `Input(5, #1)`. */
const FILE_NUMBER_FUNCTIONS: ReadonlySet<string> = new Set(['input', 'inputb']);

/** Words that start the declaration of a variable or procedure. */
const DECLARING: ReadonlySet<string> = new Set([
	'dim',
	'static',
	'private',
	'public',
	'global',
	'friend',
	'redim',
	'function',
	'property',
	'declare',
]);

interface Seen {
	readonly token: Token;
	/** Whether the token is the first of its statement. */
	readonly startsStatement: boolean;
}

/**
 * What the lexer needs to know about the statement it is in, where the meaning of a character
 * depends on it: `#` is a file number only after a file statement's keyword (`Print #1`, not
 * `Debug.Print #1/2/2003#`), after `As` in `Open`, after `,` in `Close` and in `Input(n, #f)`;
 * `Rem` is a comment only where a statement starts. It is fed every token in order.
 */
export class StatementContext {
	#previous: Seen | null = null;
	#beforePrevious: Seen | null = null;
	#atStart = true;
	/** The keyword of the current statement when it is a file statement (`line` for Line Input). */
	#fileStatement: string | null = null;
	#declaring = false;
	/** Names declared `x&(`, an array or a function of Long: `x&(1)` is one of their values. */
	readonly #longNames = new Set<string>();
	/** Open parentheses: true for one that opened the arguments of `Input(` or `InputB(`. */
	readonly #parens: boolean[] = [];

	/** Whether the next token would be the first of a statement. */
	get atStatementStart(): boolean {
		return this.#atStart;
	}

	observe(token: Token): void {
		const startsStatement = this.#atStart;
		if (token.kind === 'newline' || token.kind === 'eof') {
			this.#parens.length = 0;
			this.#fileStatement = null;
			this.#declaring = false;
		} else if (startsStatement && token.kind === 'word' && !token.bracketed) {
			this.#declaring = DECLARING.has(token.lower);
			this.#fileStatement =
				FILE_STATEMENTS.has(token.lower) || token.lower === 'open' || token.lower === 'line'
					? token.lower
					: null;
		} else if (token.kind === 'punct' && token.value === '(') {
			const callee = this.#previous?.token;
			this.#parens.push(
				callee?.kind === 'word' && !callee.bracketed && FILE_NUMBER_FUNCTIONS.has(callee.lower),
			);
		} else if (token.kind === 'punct' && token.value === ')') this.#parens.pop();
		this.#beforePrevious = this.#previous;
		this.#previous = { token, startsStatement };
		this.#atStart = this.#endsStatementPart(token, startsStatement);
	}

	/**
	 * Whether the `&` of `name&(` is a type character: in the declaration of `name`, and wherever a
	 * name declared like that is used. Any other `name&(` concatenates.
	 */
	takesLongSuffix(lower: string): boolean {
		if (this.#declaring) this.#longNames.add(lower);
		return this.#longNames.has(lower);
	}

	/** Whether a statement starts after `token`: after a line end, `:`, `Then`, `Else` or a line number. */
	#endsStatementPart(token: Token, startsStatement: boolean): boolean {
		switch (token.kind) {
			case 'newline':
				return true;
			case 'punct':
				return token.value === ':';
			case 'word':
				return token.keyword === 'then' || token.keyword === 'else';
			case 'number':
				return startsStatement && token.lineStart && token.radix === 10 && token.integral;
			default:
				return false;
		}
	}

	/** Whether a `#` here starts a file number rather than a date literal. */
	fileNumberAllowed(): boolean {
		const previous = this.#previous;
		if (!previous) return false;
		const { token } = previous;
		if (token.kind === 'word' && !token.bracketed) {
			if (previous.startsStatement) return FILE_STATEMENTS.has(token.lower);
			const before = this.#beforePrevious;
			const lineInput =
				token.lower === 'input' &&
				before?.startsStatement === true &&
				before.token.kind === 'word' &&
				before.token.lower === 'line';
			return lineInput || (token.lower === 'as' && this.#fileStatement === 'open');
		}
		if (token.kind === 'punct' && token.value === ',') {
			const paren = this.#parens.at(-1);
			return paren ?? this.#fileStatement === 'close';
		}
		return false;
	}

	/**
	 * Whether a file statement keyword lexed now keeps a following `#` for its file number
	 * (`Print#1, x`), instead of taking it as a type suffix.
	 */
	keywordTakesFileNumber(lower: string): boolean {
		if (this.#atStart) return FILE_STATEMENTS.has(lower);
		const previous = this.#previous;
		return (
			lower === 'input' &&
			previous?.startsStatement === true &&
			previous.token.kind === 'word' &&
			previous.token.lower === 'line'
		);
	}
}
