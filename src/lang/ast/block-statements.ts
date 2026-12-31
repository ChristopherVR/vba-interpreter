// Block statements ([MS-VBAL] 5.4.2): `If`, `Select Case`, `For`, `For Each`, `Do`, `While` and
// `With`, each holding the statements of its body.
import type { Span } from '../span';
import type { Expression } from './expressions';
import type { Statement } from './statements';

/** One `If`/`ElseIf` condition with its statements. */
export interface IfBranch {
	readonly kind: 'IfBranch';
	readonly span: Span;
	/** The condition. */
	readonly condition: Expression;
	/** The statements that run when the condition is true. */
	readonly body: readonly Statement[];
}

/** A block `If ... End If` or a single-line `If c Then a: b Else c`. */
export interface IfStatement {
	readonly kind: 'If';
	readonly span: Span;
	/** Whether it is written as a block or on one line. */
	readonly form: 'block' | 'singleLine';
	/** The `If` branch, then each `ElseIf`, in order. */
	readonly branches: readonly IfBranch[];
	/** The `Else` statements, or null when there is no `Else`. */
	readonly elseBody: readonly Statement[] | null;
}

/**
 * One test of a `Case` clause: a value (`Case 1`), a range (`Case 1 To 5`, `from` and `to`) or a
 * comparison (`Case Is >= 10`, `operator` and `value`).
 */
export type CaseTest =
	| { readonly kind: 'CaseValue'; readonly span: Span; readonly value: Expression }
	| {
			readonly kind: 'CaseRange';
			readonly span: Span;
			/** The lower end of the range. */
			readonly from: Expression;
			/** The upper end of the range. */
			readonly to: Expression;
	  }
	| {
			readonly kind: 'CaseIs';
			readonly span: Span;
			/** The comparison operator after `Is`. */
			readonly operator: '=' | '<>' | '<' | '>' | '<=' | '>=';
			/** The value the subject is compared with. */
			readonly value: Expression;
	  };

/** One `Case` clause of a `Select Case`, with its tests and statements. */
export interface CaseClause {
	readonly kind: 'CaseClause';
	readonly span: Span;
	/** The comma-separated tests; the clause runs when any of them matches. */
	readonly tests: readonly CaseTest[];
	/** The statements of the clause. */
	readonly body: readonly Statement[];
}

/** A `Select Case subject ... End Select` block. */
export interface SelectCaseStatement {
	readonly kind: 'SelectCase';
	readonly span: Span;
	/** The expression the cases test. */
	readonly subject: Expression;
	/** The `Case` clauses, in order (`Case Else` excluded). */
	readonly cases: readonly CaseClause[];
	/** The `Case Else` statements, or null when there is none. */
	readonly elseBody: readonly Statement[] | null;
}

/** A `For counter = start To end [Step step] ... Next` loop. */
export interface ForStatement {
	/** Present when the loop is on one line and its end follows its last statement (`: Next`). */
	readonly oneLine?: true;
	readonly kind: 'For';
	readonly span: Span;
	/** The loop variable. */
	readonly counter: Expression;
	/** The initial value. */
	readonly start: Expression;
	/** The final value. */
	readonly end: Expression;
	/** The `Step` value, or null (1). */
	readonly step: Expression | null;
	/** The loop body. */
	readonly body: readonly Statement[];
	/** The variable named after `Next`, if any. */
	readonly nextCounter: Expression | null;
	/** Whether this loop's `Next` is shared with an inner loop (`Next j, i`). */
	readonly sharedNext: boolean;
}

/** A `For Each element In collection ... Next` loop. */
export interface ForEachStatement {
	/** Present when the loop is on one line and its end follows its last statement (`: Next`). */
	readonly oneLine?: true;
	readonly kind: 'ForEach';
	readonly span: Span;
	/** The variable that takes each element. */
	readonly element: Expression;
	/** The array or collection iterated. */
	readonly collection: Expression;
	/** The loop body. */
	readonly body: readonly Statement[];
	/** The variable named after `Next`, if any. */
	readonly nextCounter: Expression | null;
	/** Whether this loop's `Next` is shared with an inner loop (`Next j, i`). */
	readonly sharedNext: boolean;
}

/** The `While` or `Until` condition of a `Do` loop. */
export interface LoopCondition {
	readonly kind: 'LoopCondition';
	readonly span: Span;
	/** `While` loops while the condition is true, `Until` while it is false. */
	readonly mode: 'While' | 'Until';
	/** Tested before each pass (`Do While`) or after it (`Loop While`). */
	readonly position: 'pre' | 'post';
	/** The condition. */
	readonly expression: Expression;
}

/** A `Do ... Loop` loop, with its condition at the top, the bottom or nowhere. */
export interface DoLoopStatement {
	/** Present when the loop is on one line and its end follows its last statement (`: Next`). */
	readonly oneLine?: true;
	readonly kind: 'DoLoop';
	readonly span: Span;
	/** The condition, or null for an endless `Do ... Loop`. */
	readonly condition: LoopCondition | null;
	/** The loop body. */
	readonly body: readonly Statement[];
}

/** A `While condition ... Wend` loop. */
export interface WhileStatement {
	/** Present when the loop is on one line and its end follows its last statement (`: Next`). */
	readonly oneLine?: true;
	readonly kind: 'While';
	readonly span: Span;
	/** The condition tested before each pass. */
	readonly condition: Expression;
	/** The loop body. */
	readonly body: readonly Statement[];
}

/** A `With object ... End With` block. */
export interface WithStatement {
	readonly kind: 'With';
	readonly span: Span;
	/** The object that `.member` and `!key` inside the block refer to. */
	readonly object: Expression;
	/** The statements of the block. */
	readonly body: readonly Statement[];
}
