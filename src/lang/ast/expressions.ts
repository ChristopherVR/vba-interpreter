import type { BuiltinTypeName } from '../keywords';
import type { Span } from '../span';
import type { DateParts, ExactDecimal, NumberLiteralType, TypeSuffix } from '../tokens';

/** A name as written: `Foo`, `s$`, `[My Name]`. Compare names case-insensitively. */
export interface NameRef {
	readonly kind: 'NameRef';
	readonly span: Span;
	readonly name: string;
	readonly suffix: TypeSuffix | null;
	readonly bracketed: boolean;
}

/** A type in an `As` clause, `New`, `TypeOf ... Is` or `Implements`: `Long`, `Excel.Range`. */
export interface TypeRef {
	readonly kind: 'TypeRef';
	readonly span: Span;
	/** The dotted name as written, `Excel.Range`. */
	readonly name: string;
	readonly parts: readonly NameRef[];
	/** The built-in type it names, when it is a single reserved type name. */
	readonly builtin: BuiltinTypeName | null;
}

export interface NumberLiteral {
	readonly kind: 'NumberLiteral';
	readonly span: Span;
	readonly value: number;
	/** The exact decimal value of a LongLong literal beyond the safe integer range, else null. */
	readonly bigValue: string | null;
	/**
	 * The exact value of a Currency literal (`922337203685477.5807@`), in ten-thousandths
	 * (`scale` 4), rounded half to even as VBA does; null for other types.
	 */
	readonly exact: ExactDecimal | null;
	readonly literalType: NumberLiteralType;
	readonly radix: 8 | 10 | 16;
	readonly suffix: TypeSuffix | null;
	/** The source text as written. */
	readonly text: string;
}

export interface StringLiteral {
	readonly kind: 'StringLiteral';
	readonly span: Span;
	readonly value: string;
}

export interface DateLiteral {
	readonly kind: 'DateLiteral';
	readonly span: Span;
	/** OLE Automation date serial. */
	readonly value: number;
	readonly parts: DateParts;
}

export interface BooleanLiteral {
	readonly kind: 'BooleanLiteral';
	readonly span: Span;
	readonly value: boolean;
}

/** `Nothing`, `Empty` or `Null`. */
export interface SpecialLiteral {
	readonly kind: 'NothingLiteral' | 'EmptyLiteral' | 'NullLiteral';
	readonly span: Span;
}

/** A simple name in an expression: a variable, constant, procedure or object. */
export interface NameExpression {
	readonly kind: 'Name';
	readonly span: Span;
	readonly name: NameRef;
}

export interface MeExpression {
	readonly kind: 'Me';
	readonly span: Span;
}

/** `object.member`, or `.member` inside a `With` block when `object` is null. */
export interface MemberAccess {
	readonly kind: 'MemberAccess';
	readonly span: Span;
	readonly object: Expression | null;
	readonly member: NameRef;
}

/** `object!key` (the default member called with the string "key"), or `!key` inside `With`. */
export interface DictionaryAccess {
	readonly kind: 'DictionaryAccess';
	readonly span: Span;
	readonly object: Expression | null;
	readonly key: NameRef;
}

/**
 * `target(arguments)`: a call, an array index or a default-member access. VBA cannot tell them
 * apart without knowing what `target` is, so the executor resolves it.
 */
export interface CallOrIndex {
	readonly kind: 'CallOrIndex';
	readonly span: Span;
	readonly target: Expression;
	readonly args: readonly Argument[];
}

/** One argument of a call: positional, named (`name:=value`) or omitted (`f(1, , 3)`). */
export interface Argument {
	readonly kind: 'Argument';
	readonly span: Span;
	/** Null when the argument is omitted. */
	readonly value: Expression | null;
	readonly name: NameRef | null;
	/** `ByVal x` passed to a `Declare`d procedure. */
	readonly byVal: boolean;
}

/** A parenthesised expression. Kept because `Foo (x)` passes `x` by value. */
export interface ParenExpression {
	readonly kind: 'Paren';
	readonly span: Span;
	readonly expression: Expression;
}

export type UnaryOperator = '-' | '+' | 'Not';

export interface UnaryExpression {
	readonly kind: 'Unary';
	readonly span: Span;
	readonly operator: UnaryOperator;
	readonly operand: Expression;
}

export type BinaryOperator =
	| '^'
	| '*'
	| '/'
	| '\\'
	| 'Mod'
	| '+'
	| '-'
	| '&'
	| '='
	| '<>'
	| '<'
	| '>'
	| '<='
	| '>='
	| 'Like'
	| 'Is'
	| 'And'
	| 'Or'
	| 'Xor'
	| 'Eqv'
	| 'Imp';

export interface BinaryExpression {
	readonly kind: 'Binary';
	readonly span: Span;
	readonly operator: BinaryOperator;
	readonly left: Expression;
	readonly right: Expression;
}

/** `TypeOf expression Is Type`. */
export interface TypeOfExpression {
	readonly kind: 'TypeOf';
	readonly span: Span;
	readonly expression: Expression;
	readonly type: TypeRef;
}

/** `New Type`. */
export interface NewExpression {
	readonly kind: 'New';
	readonly span: Span;
	readonly type: TypeRef;
}

/** `AddressOf procedure`. */
export interface AddressOfExpression {
	readonly kind: 'AddressOf';
	readonly span: Span;
	readonly procedure: Expression;
}

/** `#n`: a file number in a file statement or in `Input(n, #f)`. */
export interface FileNumberExpression {
	readonly kind: 'FileNumber';
	readonly span: Span;
	readonly expression: Expression;
}

/** What could not be parsed; a diagnostic covers the same span. */
export interface InvalidExpression {
	readonly kind: 'InvalidExpression';
	readonly span: Span;
}

export type Literal = NumberLiteral | StringLiteral | DateLiteral | BooleanLiteral | SpecialLiteral;

export type Expression =
	| Literal
	| NameExpression
	| MeExpression
	| MemberAccess
	| DictionaryAccess
	| CallOrIndex
	| ParenExpression
	| UnaryExpression
	| BinaryExpression
	| TypeOfExpression
	| NewExpression
	| AddressOfExpression
	| FileNumberExpression
	| InvalidExpression;
