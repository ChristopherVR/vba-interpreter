import { DiagnosticBag } from './diagnostics';
import { type LexResult, lex } from './lexer/lexer';
import { VbaLangLimitError } from './limits';
import { type LexicalOptions, type ResolvedLexicalOptions, resolveLexicalOptions } from './options';
import type { SourcePosition } from './span';

/** The start of every source. */
export const SOURCE_START: SourcePosition = Object.freeze({ offset: 0, line: 1, column: 1 });

/**
 * One source on its way through the front end: options resolved once, the length limit checked,
 * and one diagnostic bag for every stage. Each entry point (`parseModule`, `tokenize`,
 * `tokenizeForHighlight`, ...) starts with one.
 */
export class SourceUnit {
	readonly options: ResolvedLexicalOptions;
	readonly diagnostics: DiagnosticBag;

	constructor(
		readonly source: string,
		options: LexicalOptions = {},
		maxDiagnostics?: number,
	) {
		this.options = resolveLexicalOptions(options);
		const { limits } = this.options;
		if (source.length > limits.maxSourceLength)
			throw new VbaLangLimitError('maxSourceLength', source.length, limits.maxSourceLength);
		this.diagnostics = new DiagnosticBag(maxDiagnostics ?? limits.maxDiagnostics);
	}

	/** Lexes the source from `start` (after the module header, or the beginning). */
	lex(start: SourcePosition = SOURCE_START): LexResult {
		return lex(this.source, start, this.options, this.diagnostics);
	}
}
