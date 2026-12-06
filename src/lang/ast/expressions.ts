import type { BuiltinTypeName } from '../keywords';
import type { Span } from '../span';
import type { DateParts, ExactDecimal, NumberLiteralType, TypeSuffix } from '../tokens';

/** A name as written: `Foo`, `s$`, `[My Name]`. Compare names case-insensitively. */
export interface NameRef {
	readonly kind: 'NameRef';
	readonly span: Span;
	/** The name as written, without brackets or type suffix. */
	readonly name: string;
	/** The type-declaration character written after the name (`s$`), if any. */
	readonly suffix: TypeSuffix | null;
	/** Whether the name is written in brackets (`[My Name]`), so never a keyword. */
	readonly bracketed: boolean;
}

/** A type in an `As` clause, `New`, `TypeOf ... Is` or `Implements`: `Long`, `Excel.Range`. */
export interface TypeRef {
	readonly kind: 'TypeRef';
	readonly span: Span;
	/** The dotted name as written, `Excel.Range`. */
	readonly name: string;
	/** Each dotted part of the name, in order. */
	readonly parts: readonly NameRef[];
	/** The built-in type it names, when it is a single reserved type name. */
	readonly builtin: BuiltinTypeName | null;
}

/** A number literal: `42`, `3.5!`, `&HFF`, `1E3`, `12.5@` ([MS-VBAL] 3.3.2). */
export interface NumberLiteral {
	readonly kind: 'NumberLiteral';
	readonly span: Span;
	/** The value as a JavaScript number; a Single is already rounded to single precision. */
	readonly value: number;
	/** The exact decimal value of a LongLong literal beyond the safe integer range, else null. */
	readonly bigValue: string | null;
	/**
	 * The exact value of a Currency literal (`922337203685477.5807@`), in ten-thousandths
	 * (`scale` 4), rounded half to even as VBA does; null for other types.
	 */
	readonly exact: ExactDecimal | null;
	/** The literal's declared type, from its value, suffix and form. */
	readonly literalType: NumberLiteralType;
	/** 16 for `&H`, 8 for `&O` or `&`, 10 otherwise. */
	readonly radix: 8 | 10 | 16;
	/** The type-declaration character written after it, if any. */
	readonly suffix: TypeSuffix | null;
	/** The source text as written. */
	readonly text: string;
}

/** A string literal: `"text"`. */
export interface StringLiteral {
	readonly kind: 'StringLiteral';
	readonly span: Span;
	/** The text, with doubled quotes (`""`) already undone. */
	readonly value: string;
}

/** A date literal: `#1/2/2003#`, `#10:30 PM#` ([MS-VBAL] 3.3.3). */
export interface DateLiteral {
	readonly kind: 'DateLiteral';
	readonly span: Span;
	/** OLE Automation date serial. */
	readonly value: number;
	/** The date and time fields as read. */
	readonly parts: DateParts;
}

/** `True` or `False`. */
export interface BooleanLiteral {
	readonly kind: 'BooleanLiteral';
	readonly span: Span;
	/** True for `True`. */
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
	/** The name. */
	readonly name: NameRef;
}

/** `Me`: the current object in a class, form or document module. */
export interface MeExpression {
	readonly kind: 'Me';
	readonly span: Span;
}

/** `object.member`, or `.member` inside a `With` block when `object` is null. */
export interface MemberAccess {
	readonly kind: 'MemberAccess';
	readonly span: Span;
	/** The object expression; null inside a `With` block (`.member`). */
	readonly object: Expression | null;
	/** The member name. */
	readonly member: NameRef;
}

/** `object!key` (the default member called with the string "key"), or `!key` inside `With`. */
export interface DictionaryAccess {
	readonly kind: 'DictionaryAccess';
	readonly span: Span;
	/** The object expression; null inside a `With` block (`!key`). */
	readonly object: Expression | null;
	/** The key, as a name; it is passed as the string of its text. */
	readonly key: NameRef;
}

/**
 * `target(arguments)`: a call, an array index or a default-member access. VBA cannot tell them
 * apart without knowing what `target` is, so the executor resolves it.
 */
export interface CallOrIndex {
	readonly kind: 'CallOrIndex';
	readonly span: Span;
	/** The expression before the parentheses. */
	readonly target: Expression;
	/** The arguments, in order, omitted ones included. */
	readonly args: readonly Argument[];
}

/** One argument of a call: positional, named (`name:=value`) or omitted (`f(1, , 3)`). */
export interface Argument {
	readonly kind: 'Argument';
	readonly span: Span;
	/** Null when the argument is omitted. */
	readonly value: Expression | null;
	/** The parameter name of a named argument (`name:=value`), else null. */
	readonly name: NameRef | null;
	/** `ByVal x` passed to a `Declare`d procedure. */
	readonly byVal: boolean;
}

/** A parenthesised expression. Kept because `Foo (x)` passes `x` by value. */
export interface ParenExpression {
	readonly kind: 'Paren';
	readonly span: Span;
	/** The expression inside the parentheses. */
	readonly expression: Expression;
}

/** A unary operator: negation, unary plus, or `Not`. */
export type UnaryOperator = '-' | '+' | 'Not';

/** A unary operation: `-x`, `+x`, `Not x`. */
export interface UnaryExpression {
	readonly kind: 'Unary';
	readonly span: Span;
	/** The operator. */
	readonly operator: UnaryOperator;
	/** The expression it applies to. */
	readonly operand: Expression;
}

/**
 * A binary operator. Precedence follows [MS-VBAL] 5.6.9, and every one is left-associative, `^`
 * included.
 */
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

/** A binary operation: `a + b`, `s Like "A*"`, `x Is Nothing`. */
export interface BinaryExpression {
	readonly kind: 'Binary';
	readonly span: Span;
	/** The operator. */
	readonly operator: BinaryOperator;
	/** The left operand. */
	readonly left: Expression;
	/** The right operand. */
	readonly right: Expression;
}

/** `TypeOf expression Is Type`. */
export interface TypeOfExpression {
	readonly kind: 'TypeOf';
	readonly span: Span;
	/** The object tested. */
	readonly expression: Expression;
	/** The type it is tested against. */
	readonly type: TypeRef;
}

/** `New Type`. */
export interface NewExpression {
	readonly kind: 'New';
	readonly span: Span;
	/** The class to create. */
	readonly type: TypeRef;
}

/** `AddressOf procedure`. */
export interface AddressOfExpression {
	readonly kind: 'AddressOf';
	readonly span: Span;
	/** The procedure named. */
	readonly procedure: Expression;
}

/** `#n`: a file number in a file statement or in `Input(n, #f)`. */
export interface FileNumberExpression {
	readonly kind: 'FileNumber';
	readonly span: Span;
	/** The file number, without the `#`. */
	readonly expression: Expression;
}

/** What could not be parsed; a diagnostic covers the same span. */
export interface InvalidExpression {
	readonly kind: 'InvalidExpression';
	readonly span: Span;
}

/** Any literal expression. */
export type Literal = NumberLiteral | StringLiteral | DateLiteral | BooleanLiteral | SpecialLiteral;

/**
 * Any expression node. Like every node of the tree, each has a `kind` discriminant and a `span`,
 * the source range it covers.
 */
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
