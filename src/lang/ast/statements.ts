import type { Span } from '../span';
import type {
	ArrayBound,
	AsClause,
	AttributeStatement,
	ConstDeclaration,
	VariableDeclaration,
} from './declarations';
import type { Argument, Expression, NameRef } from './expressions';

/** A label (`Retry:`) or line number (`100`) that `GoTo`, `GoSub`, `Resume` and `On` name. */
export interface LabelRef {
	readonly kind: 'LabelRef';
	readonly span: Span;
	/** The label name, or the line number's digits. */
	readonly name: string;
	/** Whether it is a line number (`100`) rather than a name (`Retry`). */
	readonly isLineNumber: boolean;
}

/** A label definition at the start of a line. Statements after it on the line follow it. */
export interface LabelStatement {
	readonly kind: 'Label';
	readonly span: Span;
	/** The label or line number defined. */
	readonly label: LabelRef;
}

/** `[Let] target = value` or `Set target = value`. */
export interface AssignmentStatement {
	readonly kind: 'Assignment';
	readonly span: Span;
	/** `Set` for an object assignment, else `Let`. */
	readonly assignment: 'Let' | 'Set';
	/** Whether `Let` is written. */
	readonly explicitLet: boolean;
	/** What is assigned to: a variable, element, field or property. */
	readonly target: Expression;
	/** The value assigned. */
	readonly value: Expression;
}

/**
 * A call statement: `Call Foo(a)`, `Foo a, b`, `obj.Method`, `Foo (x)`. Without `Call`, a single
 * parenthesised argument stays a `Paren` expression (it is passed by value).
 */
export interface CallStatement {
	readonly kind: 'Call';
	readonly span: Span;
	/** What is called, without its argument list: a name or a member access. */
	readonly callee: Expression;
	/** The arguments, in order. */
	readonly args: readonly Argument[];
	/** Whether the `Call` keyword is written. */
	readonly explicitCall: boolean;
}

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
	readonly kind: 'DoLoop';
	readonly span: Span;
	/** The condition, or null for an endless `Do ... Loop`. */
	readonly condition: LoopCondition | null;
	/** The loop body. */
	readonly body: readonly Statement[];
}

/** A `While condition ... Wend` loop. */
export interface WhileStatement {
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

/** An `Exit Do`, `Exit For`, `Exit Function`, `Exit Property` or `Exit Sub` statement. */
export interface ExitStatement {
	readonly kind: 'Exit';
	readonly span: Span;
	/** What it exits. */
	readonly target: 'Do' | 'For' | 'Function' | 'Property' | 'Sub';
}

/** A `GoTo label` or `GoSub label` statement. */
export interface GoToStatement {
	readonly kind: 'GoTo' | 'GoSub';
	readonly span: Span;
	/** The label jumped to. */
	readonly label: LabelRef;
}

/** A `Return` (from `GoSub`), `Stop` or `End` statement. */
export interface SimpleStatement {
	readonly kind: 'Return' | 'Stop' | 'End';
	readonly span: Span;
}

/** `On [Local] Error GoTo label | GoTo 0 | GoTo -1 | Resume Next`. */
export interface OnErrorStatement {
	readonly kind: 'OnError';
	readonly span: Span;
	/** Whether `Local` is written (`On Local Error`). */
	readonly local: boolean;
	/** `goto`: jump to `label`; `resumeNext`; `disable` is `GoTo 0`; `clear` is `GoTo -1`. */
	readonly action: 'goto' | 'resumeNext' | 'disable' | 'clear';
	/** The handler label for `goto`, else null. */
	readonly label: LabelRef | null;
}

/** `Resume`, `Resume 0` (retry), `Resume Next`, `Resume label`. */
export interface ResumeStatement {
	readonly kind: 'Resume';
	readonly span: Span;
	/**
	 * `retry` runs the failing statement again, `next` the one after it, `label` jumps to `label`.
	 */
	readonly action: 'retry' | 'next' | 'label';
	/** The label for `label`, else null. */
	readonly label: LabelRef | null;
}

/** `On n GoTo a, b` or `On n GoSub a, b`. */
export interface OnGoToStatement {
	readonly kind: 'OnGoTo';
	readonly span: Span;
	/** The 1-based index of the label to jump to. */
	readonly selector: Expression;
	/** Whether it is `On ... GoSub` rather than `On ... GoTo`. */
	readonly gosub: boolean;
	/** The labels, in order. */
	readonly labels: readonly LabelRef[];
}

/** One array of a `ReDim` statement: `a(1 To n) As Long`. */
export interface ReDimClause {
	readonly kind: 'ReDimClause';
	readonly span: Span;
	/** The array resized. */
	readonly target: Expression;
	/** The new bounds, one per dimension. */
	readonly bounds: readonly ArrayBound[];
	/** The `As` clause, or null. */
	readonly asClause: AsClause | null;
}

/** A `ReDim [Preserve] a(...), ...` statement. */
export interface ReDimStatement {
	readonly kind: 'ReDim';
	readonly span: Span;
	/** Whether `Preserve` is written: existing elements are kept. */
	readonly preserve: boolean;
	/** Each array resized, in order. */
	readonly clauses: readonly ReDimClause[];
}

/** An `Erase a, b` statement. */
export interface EraseStatement {
	readonly kind: 'Erase';
	readonly span: Span;
	/** The arrays erased. */
	readonly targets: readonly Expression[];
}

/** A `RaiseEvent Name(args)` statement. */
export interface RaiseEventStatement {
	readonly kind: 'RaiseEvent';
	readonly span: Span;
	/** The event raised. */
	readonly name: NameRef;
	/** The arguments, in order. */
	readonly args: readonly Argument[];
}

/** `Mid[B][$](target, start[, length]) = value`. */
export interface MidAssignmentStatement {
	readonly kind: 'MidAssignment';
	readonly span: Span;
	/** `Mid` counts characters, `MidB` bytes. */
	readonly function: 'Mid' | 'MidB';
	/** The string variable changed. */
	readonly target: Expression;
	/** The 1-based start position. */
	readonly start: Expression;
	/** How much to replace, or null for as much as `value` holds. */
	readonly length: Expression | null;
	/** The replacement text. */
	readonly value: Expression;
}

/** `LSet a = b` or `RSet a = b`. */
export interface LSetStatement {
	readonly kind: 'LSet' | 'RSet';
	readonly span: Span;
	/** The variable assigned. */
	readonly target: Expression;
	/** The value assigned. */
	readonly value: Expression;
}

/** `Name old As new`. */
export interface NameStatement {
	readonly kind: 'Name';
	readonly span: Span;
	/** The current path. */
	readonly oldPath: Expression;
	/** The new path. */
	readonly newPath: Expression;
}

/** `Error n`. */
export interface ErrorStatement {
	readonly kind: 'Error';
	readonly span: Span;
	/** The error number raised. */
	readonly number: Expression;
}

/** What could not be parsed; a diagnostic covers the same span. */
export interface InvalidStatement {
	readonly kind: 'InvalidStatement';
	readonly span: Span;
}

export type * from './file-statements';
import type { FileStatement } from './file-statements';

/**
 * Any statement node. Like every node of the tree, each has a `kind` discriminant and a `span`, the
 * source range it covers.
 */
export type Statement =
	| LabelStatement
	| AssignmentStatement
	| CallStatement
	| IfStatement
	| SelectCaseStatement
	| ForStatement
	| ForEachStatement
	| DoLoopStatement
	| WhileStatement
	| WithStatement
	| ExitStatement
	| GoToStatement
	| SimpleStatement
	| OnErrorStatement
	| ResumeStatement
	| OnGoToStatement
	| ReDimStatement
	| EraseStatement
	| RaiseEventStatement
	| MidAssignmentStatement
	| LSetStatement
	| NameStatement
	| ErrorStatement
	| FileStatement
	| VariableDeclaration
	| ConstDeclaration
	| AttributeStatement
	| InvalidStatement;
