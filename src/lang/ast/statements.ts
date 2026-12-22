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
	/** The array resized: a name, or a member access expression (`a(0).Items`). */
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
	/** Set for `RaiseEvent Name()`: VBA refuses empty parentheses here. */
	readonly emptyParentheses?: true;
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

export type * from './block-statements';
export type * from './file-statements';
import type {
	DoLoopStatement,
	ForEachStatement,
	ForStatement,
	IfStatement,
	SelectCaseStatement,
	WhileStatement,
	WithStatement,
} from './block-statements';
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
