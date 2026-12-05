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
	readonly name: string;
	readonly isLineNumber: boolean;
}

/** A label definition at the start of a line. Statements after it on the line follow it. */
export interface LabelStatement {
	readonly kind: 'Label';
	readonly span: Span;
	readonly label: LabelRef;
}

/** `[Let] target = value` or `Set target = value`. */
export interface AssignmentStatement {
	readonly kind: 'Assignment';
	readonly span: Span;
	readonly assignment: 'Let' | 'Set';
	/** Whether `Let` is written. */
	readonly explicitLet: boolean;
	readonly target: Expression;
	readonly value: Expression;
}

/**
 * A call statement: `Call Foo(a)`, `Foo a, b`, `obj.Method`, `Foo (x)`. Without `Call`, a single
 * parenthesised argument stays a `Paren` expression (it is passed by value).
 */
export interface CallStatement {
	readonly kind: 'Call';
	readonly span: Span;
	readonly callee: Expression;
	readonly args: readonly Argument[];
	readonly explicitCall: boolean;
}

/** One `If`/`ElseIf` condition with its statements. */
export interface IfBranch {
	readonly kind: 'IfBranch';
	readonly span: Span;
	readonly condition: Expression;
	readonly body: readonly Statement[];
}

/** A block `If ... End If` or a single-line `If c Then a: b Else c`. */
export interface IfStatement {
	readonly kind: 'If';
	readonly span: Span;
	readonly form: 'block' | 'singleLine';
	readonly branches: readonly IfBranch[];
	readonly elseBody: readonly Statement[] | null;
}

export type CaseTest =
	| { readonly kind: 'CaseValue'; readonly span: Span; readonly value: Expression }
	| {
			readonly kind: 'CaseRange';
			readonly span: Span;
			readonly from: Expression;
			readonly to: Expression;
	  }
	| {
			readonly kind: 'CaseIs';
			readonly span: Span;
			readonly operator: '=' | '<>' | '<' | '>' | '<=' | '>=';
			readonly value: Expression;
	  };

export interface CaseClause {
	readonly kind: 'CaseClause';
	readonly span: Span;
	readonly tests: readonly CaseTest[];
	readonly body: readonly Statement[];
}

export interface SelectCaseStatement {
	readonly kind: 'SelectCase';
	readonly span: Span;
	readonly subject: Expression;
	readonly cases: readonly CaseClause[];
	readonly elseBody: readonly Statement[] | null;
}

export interface ForStatement {
	readonly kind: 'For';
	readonly span: Span;
	readonly counter: Expression;
	readonly start: Expression;
	readonly end: Expression;
	readonly step: Expression | null;
	readonly body: readonly Statement[];
	/** The variable named after `Next`, if any. */
	readonly nextCounter: Expression | null;
	/** Whether this loop's `Next` is shared with an inner loop (`Next j, i`). */
	readonly sharedNext: boolean;
}

export interface ForEachStatement {
	readonly kind: 'ForEach';
	readonly span: Span;
	readonly element: Expression;
	readonly collection: Expression;
	readonly body: readonly Statement[];
	readonly nextCounter: Expression | null;
	readonly sharedNext: boolean;
}

export interface LoopCondition {
	readonly kind: 'LoopCondition';
	readonly span: Span;
	readonly mode: 'While' | 'Until';
	/** Tested before each pass (`Do While`) or after it (`Loop While`). */
	readonly position: 'pre' | 'post';
	readonly expression: Expression;
}

export interface DoLoopStatement {
	readonly kind: 'DoLoop';
	readonly span: Span;
	readonly condition: LoopCondition | null;
	readonly body: readonly Statement[];
}

export interface WhileStatement {
	readonly kind: 'While';
	readonly span: Span;
	readonly condition: Expression;
	readonly body: readonly Statement[];
}

export interface WithStatement {
	readonly kind: 'With';
	readonly span: Span;
	readonly object: Expression;
	readonly body: readonly Statement[];
}

export interface ExitStatement {
	readonly kind: 'Exit';
	readonly span: Span;
	readonly target: 'Do' | 'For' | 'Function' | 'Property' | 'Sub';
}

export interface GoToStatement {
	readonly kind: 'GoTo' | 'GoSub';
	readonly span: Span;
	readonly label: LabelRef;
}

export interface SimpleStatement {
	readonly kind: 'Return' | 'Stop' | 'End';
	readonly span: Span;
}

/** `On [Local] Error GoTo label | GoTo 0 | GoTo -1 | Resume Next`. */
export interface OnErrorStatement {
	readonly kind: 'OnError';
	readonly span: Span;
	readonly local: boolean;
	/** `goto`: jump to `label`; `resumeNext`; `disable` is `GoTo 0`; `clear` is `GoTo -1`. */
	readonly action: 'goto' | 'resumeNext' | 'disable' | 'clear';
	readonly label: LabelRef | null;
}

/** `Resume`, `Resume 0` (retry), `Resume Next`, `Resume label`. */
export interface ResumeStatement {
	readonly kind: 'Resume';
	readonly span: Span;
	readonly action: 'retry' | 'next' | 'label';
	readonly label: LabelRef | null;
}

/** `On n GoTo a, b` or `On n GoSub a, b`. */
export interface OnGoToStatement {
	readonly kind: 'OnGoTo';
	readonly span: Span;
	readonly selector: Expression;
	readonly gosub: boolean;
	readonly labels: readonly LabelRef[];
}

export interface ReDimClause {
	readonly kind: 'ReDimClause';
	readonly span: Span;
	readonly target: Expression;
	readonly bounds: readonly ArrayBound[];
	readonly asClause: AsClause | null;
}

export interface ReDimStatement {
	readonly kind: 'ReDim';
	readonly span: Span;
	readonly preserve: boolean;
	readonly clauses: readonly ReDimClause[];
}

export interface EraseStatement {
	readonly kind: 'Erase';
	readonly span: Span;
	readonly targets: readonly Expression[];
}

export interface RaiseEventStatement {
	readonly kind: 'RaiseEvent';
	readonly span: Span;
	readonly name: NameRef;
	readonly args: readonly Argument[];
}

/** `Mid[B][$](target, start[, length]) = value`. */
export interface MidAssignmentStatement {
	readonly kind: 'MidAssignment';
	readonly span: Span;
	readonly function: 'Mid' | 'MidB';
	readonly target: Expression;
	readonly start: Expression;
	readonly length: Expression | null;
	readonly value: Expression;
}

/** `LSet a = b` or `RSet a = b`. */
export interface LSetStatement {
	readonly kind: 'LSet' | 'RSet';
	readonly span: Span;
	readonly target: Expression;
	readonly value: Expression;
}

/** `Name old As new`. */
export interface NameStatement {
	readonly kind: 'Name';
	readonly span: Span;
	readonly oldPath: Expression;
	readonly newPath: Expression;
}

/** `Error n`. */
export interface ErrorStatement {
	readonly kind: 'Error';
	readonly span: Span;
	readonly number: Expression;
}

/** What could not be parsed; a diagnostic covers the same span. */
export interface InvalidStatement {
	readonly kind: 'InvalidStatement';
	readonly span: Span;
}

export type * from './file-statements';
import type { FileStatement } from './file-statements';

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
