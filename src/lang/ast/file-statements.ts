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
	readonly fileNumber: Expression | null;
	readonly items: readonly OutputItem[];
}

/** `Open path For mode [Access a] [lock] As [#]n [Len = r]`. */
export interface OpenStatement {
	readonly kind: 'Open';
	readonly span: Span;
	readonly path: Expression;
	/** Null when `For mode` is omitted (Random). */
	readonly mode: 'Append' | 'Binary' | 'Input' | 'Output' | 'Random' | null;
	readonly access: 'Read' | 'Write' | 'ReadWrite' | null;
	readonly lock: 'Shared' | 'LockRead' | 'LockWrite' | 'LockReadWrite' | null;
	readonly fileNumber: Expression;
	readonly recordLength: Expression | null;
}

/** `Close [#a, #b]`, or `Reset`-like `Close` with no list. */
export interface CloseStatement {
	readonly kind: 'Close';
	readonly span: Span;
	readonly fileNumbers: readonly Expression[];
}

/** `Input #n, a, b`. */
export interface InputStatement {
	readonly kind: 'Input';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly targets: readonly Expression[];
}

/** `Line Input #n, s`. */
export interface LineInputStatement {
	readonly kind: 'LineInput';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly target: Expression;
}

/** `Write #n, a, b`. */
export interface WriteStatement {
	readonly kind: 'Write';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly items: readonly OutputItem[];
}

/** `Get #n, [record], target` or `Put #n, [record], value`. */
export interface GetPutStatement {
	readonly kind: 'Get' | 'Put';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly recordNumber: Expression | null;
	readonly target: Expression;
}

/** `Seek #n, position`. */
export interface SeekStatement {
	readonly kind: 'Seek';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly position: Expression;
}

/** `Lock #n[, from [To to]]` or `Unlock`. */
export interface LockStatement {
	readonly kind: 'Lock' | 'Unlock';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly from: Expression | null;
	readonly to: Expression | null;
}

/** `Width #n, width`. */
export interface WidthStatement {
	readonly kind: 'Width';
	readonly span: Span;
	readonly fileNumber: Expression;
	readonly width: Expression;
}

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
