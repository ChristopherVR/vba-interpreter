import type { Span } from '../span';
import type { Expression } from './expressions';

/** One item of a `Print` or `Debug.Print` list, with the separator that follows it. */
export interface OutputItem {
	readonly kind: 'OutputItem';
	readonly span: Span;
	/** `Spc(n)`, `Tab(n)`, bare `Tab`, or a value. */
	readonly form: 'value' | 'spc' | 'tab';
	/** The value, or the count of `Spc(n)`/`Tab(n)`; null for bare `Tab` or an empty item. */
	readonly value: Expression | null;
	/** `;` keeps the position, `,` moves to the next print zone; null at the end. */
	readonly separator: ';' | ',' | null;
}

/** `Debug.Print items` or `Print #n, items`. */
export interface PrintStatement {
	readonly kind: 'Print';
	readonly span: Span;
	/** `debug` for `Debug.Print`, `file` for `Print #n`. */
	readonly channel: 'debug' | 'file';
	/** The file number of `Print #n`, without the `#`; null for `Debug.Print`. */
	readonly fileNumber: Expression | null;
	/** The items printed, in order. */
	readonly items: readonly OutputItem[];
}

/** `Open path For mode [Access a] [lock] As [#]n [Len = r]`. */
export interface OpenStatement {
	readonly kind: 'Open';
	readonly span: Span;
	/** The file path. */
	readonly path: Expression;
	/** Null when `For mode` is omitted (Random). */
	readonly mode: 'Append' | 'Binary' | 'Input' | 'Output' | 'Random' | null;
	/** The `Access` clause, or null when omitted. */
	readonly access: 'Read' | 'Write' | 'ReadWrite' | null;
	/** The lock clause, or null when omitted. */
	readonly lock: 'Shared' | 'LockRead' | 'LockWrite' | 'LockReadWrite' | null;
	/** The file number after `As`, without the `#`. */
	readonly fileNumber: Expression;
	/** The `Len =` record length, or null when omitted. */
	readonly recordLength: Expression | null;
}

/** `Close [#a, #b]`, or `Reset`-like `Close` with no list. */
export interface CloseStatement {
	readonly kind: 'Close';
	readonly span: Span;
	/** The file numbers to close, without `#`; empty to close every open file. */
	readonly fileNumbers: readonly Expression[];
}

/** `Input #n, a, b`. */
export interface InputStatement {
	readonly kind: 'Input';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The variables read into, in order. */
	readonly targets: readonly Expression[];
}

/** `Line Input #n, s`. */
export interface LineInputStatement {
	readonly kind: 'LineInput';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The string variable that receives the line. */
	readonly target: Expression;
}

/** `Write #n, a, b`. */
export interface WriteStatement {
	readonly kind: 'Write';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The items written, in order. */
	readonly items: readonly OutputItem[];
}

/** `Get #n, [record], target` or `Put #n, [record], value`. */
export interface GetPutStatement {
	readonly kind: 'Get' | 'Put';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The record number or byte position, or null when omitted (the current position). */
	readonly recordNumber: Expression | null;
	/** The variable read into (`Get`) or written from (`Put`). */
	readonly target: Expression;
}

/** `Seek #n, position`. */
export interface SeekStatement {
	readonly kind: 'Seek';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The new record number or byte position. */
	readonly position: Expression;
}

/** `Lock #n[, from [To to]]` or `Unlock`. */
export interface LockStatement {
	readonly kind: 'Lock' | 'Unlock';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The first record or byte, or null when omitted. */
	readonly from: Expression | null;
	/** The last record or byte (after `To`), or null when omitted. */
	readonly to: Expression | null;
}

/** `Width #n, width`. */
export interface WidthStatement {
	readonly kind: 'Width';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly fileNumber: Expression;
	/** The line width. */
	readonly width: Expression;
}

/** A statement that reads, writes or manages a file opened with `Open`, or `Debug.Print`. */
export type FileStatement =
	| PrintStatement
	| OpenStatement
	| CloseStatement
	| InputStatement
	| LineInputStatement
	| WriteStatement
	| GetPutStatement
	| SeekStatement
	| LockStatement
	| WidthStatement;
