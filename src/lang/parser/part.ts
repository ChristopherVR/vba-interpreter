import type { TokenCursor } from './cursor';
import type { Parser } from './parser';

/**
 * A parser for one family of constructs (expressions, blocks, declarations...). The families
 * share one {@link Parser}, through which they call each other, and its cursor.
 */
export abstract class ParserPart {
	constructor(protected readonly parser: Parser) {}

	protected get p(): TokenCursor {
		return this.parser.cursor;
	}
}
