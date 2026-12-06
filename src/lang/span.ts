/**
 * A point in the source text. `offset` counts UTF-16 code units from the start of the source;
 * `line` and `column` are 1-based (column in UTF-16 code units), as the VBA editor shows them.
 */
export interface SourcePosition {
	/** UTF-16 code units from the start of the source, 0-based. */
	readonly offset: number;
	/** The 1-based line number. */
	readonly line: number;
	/** The 1-based column, in UTF-16 code units. */
	readonly column: number;
}

/** The half-open range `[start, end)` a token or node covers. */
export interface Span {
	/** The first position covered. */
	readonly start: SourcePosition;
	/** The position just past the last one covered. */
	readonly end: SourcePosition;
}

/** The span from the start of `first` to the end of `last`. */
export function spanFrom(first: Span, last: Span): Span {
	return { start: first.start, end: last.end };
}

/** An empty span at `position`, used for what is missing (an expected token, an omitted argument). */
export function emptySpanAt(position: SourcePosition): Span {
	return { start: position, end: position };
}

/** Whether `offset` falls inside `span`. */
export function spanContains(span: Span, offset: number): boolean {
	return offset >= span.start.offset && offset < span.end.offset;
}
