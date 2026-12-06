// The statement compiler as its handler tables see it (type-only, so the tables and the compiler
// do not import each other).
import type { Statement } from '../../lang/index';
import type { CodeBuilder } from './builder';
import type { ExpressionCompiler } from './expressions';

/** The statement node of a kind (`GoTo` and `GoSub` share one node type). */
export type StatementOf<K, S = Statement> = S extends { readonly kind: infer KK }
	? K extends KK
		? S
		: never
	: never;

export interface StatementCompilerLike {
	readonly x: ExpressionCompiler;
	readonly b: CodeBuilder;
	/** Compiles a list of statements in order. */
	block(body: readonly Statement[]): void;
	/** Sets the source line of the instructions emitted next. */
	at(node: { readonly span: { readonly start: { readonly line: number } } }): void;
}

export type StatementHandler<K extends Statement['kind']> = (
	c: StatementCompilerLike,
	s: StatementOf<K>,
) => void;

export type StatementHandlers = { readonly [K in Statement['kind']]: StatementHandler<K> };
