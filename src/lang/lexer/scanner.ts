import type { SourcePosition } from '../span';

/** A cursor over the source that keeps the line and column of its position. */
export class Scanner {
	pos: number;
	line: number;
	column: number;

	constructor(
		readonly source: string,
		start: SourcePosition,
	) {
		this.pos = start.offset;
		this.line = start.line;
		this.column = start.column;
	}

	position(): SourcePosition {
		return { offset: this.pos, line: this.line, column: this.column };
	}

	/** The character `ahead` code units on, or '' past the end. */
	peek(ahead = 0): string {
		return this.source.charAt(this.pos + ahead);
	}

	/** Moves over one code unit, counting a line break (`\r\n`, `\r` or `\n`) once. */
	advance(): void {
		const ch = this.source.charAt(this.pos);
		this.pos++;
		if (ch === '\n' || (ch === '\r' && this.source.charAt(this.pos) !== '\n')) {
			this.line++;
			this.column = 1;
		} else this.column++;
	}

	/** Moves over `count` code units known to hold no line break. */
	advanceBy(count: number): void {
		this.pos += count;
		this.column += count;
	}

	/** Moves over one line break, if there is one here. */
	skipLineBreak(): boolean {
		const ch = this.peek();
		if (ch === '\r') {
			this.advance();
			if (this.peek() === '\n') this.advance();
			return true;
		}
		if (ch === '\n') {
			this.advance();
			return true;
		}
		return false;
	}

	/** The offset of the end of the current physical line (before its line break). */
	lineEnd(): number {
		let i = this.pos;
		const { source } = this;
		while (i < source.length) {
			const ch = source.charCodeAt(i);
			if (ch === 10 || ch === 13) break;
			i++;
		}
		return i;
	}
}

/** Whitespace inside a line: space, tab and the Unicode space separators ([MS-VBAL] 3.2.2). */
export function isSpace(ch: string): boolean {
	return (
		ch === ' ' ||
		ch === '\t' ||
		ch === '　' ||
		ch === ' ' ||
		ch === '\u0019' ||
		(ch > '\u007f' && /\p{Zs}/u.test(ch))
	);
}

export function isLineBreak(ch: string): boolean {
	return ch === '\n' || ch === '\r';
}

export function isDigit(ch: string): boolean {
	return ch >= '0' && ch <= '9';
}

/** A character that may start a name: an ASCII or Unicode letter. */
export function isNameStart(ch: string): boolean {
	if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) return true;
	return ch > '\u007f' && /\p{L}/u.test(ch);
}

/** A character that may continue a name. */
export function isNamePart(ch: string): boolean {
	return (
		isNameStart(ch) ||
		isDigit(ch) ||
		ch === '_' ||
		(ch > '\u007f' && /[\p{Mn}\p{Mc}\p{Nd}]/u.test(ch))
	);
}

/** Whether only spaces lie between `from` and the end of its physical line. */
export function restOfLineIsBlank(source: string, from: number): boolean {
	for (let i = from; i < source.length; i++) {
		const ch = source.charAt(i);
		if (isLineBreak(ch)) return true;
		if (!isSpace(ch)) return false;
	}
	return true;
}
