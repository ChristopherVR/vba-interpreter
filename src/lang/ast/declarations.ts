import type { Span } from '../span';
import type { Expression, NameRef, TypeRef } from './expressions';
import type { Statement } from './statements';

/** `As [New] Type [* length]`, with `()` for an array return type. */
export interface AsClause {
	readonly kind: 'AsClause';
	readonly span: Span;
	/** The type named. */
	readonly type: TypeRef;
	/** `As New Class`: the object is created on first use. */
	readonly isNew: boolean;
	/** `String * n`: a fixed-length string. */
	readonly fixedLength: Expression | null;
	/** `Function F() As Long()`: the procedure returns an array. */
	readonly isArray: boolean;
}

/** One dimension of an array: `[lower To] upper`. */
export interface ArrayBound {
	readonly kind: 'ArrayBound';
	readonly span: Span;
	/** The lower bound; null when omitted (the module's `Option Base` applies). */
	readonly lower: Expression | null;
	/** The upper bound. */
	readonly upper: Expression;
}

/** The parenthesised dimensions after a name. An empty list is a dynamic array `a()`. */
export interface ArrayDimensions {
	readonly kind: 'ArrayDimensions';
	readonly span: Span;
	/** One bound per dimension; empty for a dynamic array. */
	readonly bounds: readonly ArrayBound[];
}

/** An access modifier as written. `Global` is the old spelling of `Public`. */
export type Scope = 'Public' | 'Private' | 'Global' | 'Friend';

/** One name of a `Dim`, `Private`, `Public`, `Global` or `Static` statement. */
export interface VariableDeclarator {
	readonly kind: 'VariableDeclarator';
	readonly span: Span;
	/** The variable name. */
	readonly name: NameRef;
	/** Declared `WithEvents`, so `name_Event` Subs handle the object's events. */
	readonly withEvents: boolean;
	/** The parenthesised array dimensions (`a(1 To 3)`, `a()`), or null when it is not an array. */
	readonly dimensions: ArrayDimensions | null;
	/** The `As` clause, or null (Variant, or the type a suffix or `DefType` gives). */
	readonly asClause: AsClause | null;
}

/** `Dim`, `Static`, or a module-level `Private`/`Public`/`Global` variable declaration. */
export interface VariableDeclaration {
	readonly kind: 'VariableDeclaration';
	readonly span: Span;
	/** The keyword that starts the statement. */
	readonly keyword: 'Dim' | 'Static' | 'Private' | 'Public' | 'Global';
	/** Each variable declared, in order. */
	readonly declarators: readonly VariableDeclarator[];
}

/** One name of a `Const` statement: `Pi As Double = 3.14159`. */
export interface ConstantDeclarator {
	readonly kind: 'ConstantDeclarator';
	readonly span: Span;
	/** The constant name. */
	readonly name: NameRef;
	/** The `As` clause, or null when the type comes from the value. */
	readonly asClause: AsClause | null;
	/** The value, a constant expression. */
	readonly value: Expression;
}

/** `[scope] Const a [As T] = value, ...`. */
export interface ConstDeclaration {
	readonly kind: 'ConstDeclaration';
	readonly span: Span;
	/** The scope keyword, or null when none is written. */
	readonly scope: Scope | null;
	/** Each constant declared, in order. */
	readonly declarators: readonly ConstantDeclarator[];
}

/** One field of a user-defined type: `Name As String` or `Values(1 To 3) As Long`. */
export interface TypeMember {
	readonly kind: 'TypeMember';
	readonly span: Span;
	/** The field name. */
	readonly name: NameRef;
	/** The array dimensions of an array field, or null. */
	readonly dimensions: ArrayDimensions | null;
	/** The field's `As` clause, or null (Variant). */
	readonly asClause: AsClause | null;
}

/** A user-defined type: `[scope] Type Name ... End Type`. */
export interface TypeDeclaration {
	readonly kind: 'TypeDeclaration';
	readonly span: Span;
	/** The scope keyword, or null (Public). */
	readonly scope: Scope | null;
	/** The type name. */
	readonly name: NameRef;
	/** The fields, in order. */
	readonly members: readonly TypeMember[];
}

/** One member of an `Enum`: `Red` or `Red = 1`. */
export interface EnumMember {
	readonly kind: 'EnumMember';
	readonly span: Span;
	/** The member name. */
	readonly name: NameRef;
	/** The value expression; null means one more than the previous member (0 for the first). */
	readonly value: Expression | null;
}

/** `[scope] Enum Name ... End Enum`. */
export interface EnumDeclaration {
	readonly kind: 'EnumDeclaration';
	readonly span: Span;
	/** The scope keyword, or null (Public). */
	readonly scope: Scope | null;
	/** The enum name. */
	readonly name: NameRef;
	/** The members, in order. */
	readonly members: readonly EnumMember[];
}

/** One parameter of a procedure, event or `Declare`. */
export interface Parameter {
	readonly kind: 'Parameter';
	readonly span: Span;
	/** The parameter name. */
	readonly name: NameRef;
	/** Declared `Optional`. */
	readonly optional: boolean;
	/** The passing mode as written; null means the default, ByRef. */
	readonly passing: 'ByVal' | 'ByRef' | null;
	/** Declared `ParamArray`: it takes the remaining arguments as an array. */
	readonly paramArray: boolean;
	/** `name()`: the parameter is an array. */
	readonly isArray: boolean;
	/** The `As` clause, or null (Variant). */
	readonly asClause: AsClause | null;
	/** The default of an `Optional` parameter (`Optional n = 1`), or null. */
	readonly defaultValue: Expression | null;
}

/** `[scope] Declare [PtrSafe] Sub|Function name [CDecl] Lib "lib" [Alias "alias"] (...)`. */
export interface DeclareStatement {
	readonly kind: 'DeclareStatement';
	readonly span: Span;
	/** The scope keyword, or null (Public). */
	readonly scope: Scope | null;
	/** Whether `PtrSafe` is written. */
	readonly ptrSafe: boolean;
	/** Whether `CDecl` is written. */
	readonly cdecl: boolean;
	/** Whether it declares a `Sub` or a `Function`. */
	readonly procedureKind: 'Sub' | 'Function';
	/** The name VBA code calls it by. */
	readonly name: NameRef;
	/** The library name after `Lib`, without quotes. */
	readonly lib: string;
	/** The entry point name after `Alias`, without quotes, or null. */
	readonly alias: string | null;
	/** The parameters, in order. */
	readonly parameters: readonly Parameter[];
	/** The return type of a `Function`, or null. */
	readonly returnType: AsClause | null;
}

/** `[Public] Event Name(params)`. */
export interface EventDeclaration {
	readonly kind: 'EventDeclaration';
	readonly span: Span;
	/** The scope keyword, or null (Public). */
	readonly scope: Scope | null;
	/** The event name. */
	readonly name: NameRef;
	/** The parameters, in order. */
	readonly parameters: readonly Parameter[];
}

/** `Implements Interface`. */
export interface ImplementsStatement {
	readonly kind: 'ImplementsStatement';
	readonly span: Span;
	/** The interface (a class) named. */
	readonly type: TypeRef;
}

/** A letter range of a `DefType` statement: `A-Z` or `S`. */
export interface LetterRange {
	readonly kind: 'LetterRange';
	readonly span: Span;
	/** The first letter, upper-cased. */
	readonly from: string;
	/** The last letter, upper-cased; equal to `from` for a single letter. */
	readonly to: string;
}

/** `DefInt A-Z` and the other `DefType` statements. */
export interface DefTypeStatement {
	readonly kind: 'DefTypeStatement';
	readonly span: Span;
	/** The type the statement gives: `Integer` for `DefInt`, and so on. */
	readonly type:
		| 'Boolean'
		| 'Byte'
		| 'Currency'
		| 'Date'
		| 'Double'
		| 'Integer'
		| 'Long'
		| 'LongLong'
		| 'LongPtr'
		| 'Object'
		| 'Single'
		| 'String'
		| 'Variant'
		| 'Decimal';
	/** The letter ranges, in order. */
	readonly ranges: readonly LetterRange[];
}

/**
 * An `Option` statement: `Option Explicit`, `Option Base 0|1` (`base`), `Option Compare
 * Binary|Text|Database` (`mode`) or `Option Private Module`.
 */
export type OptionStatement =
	| { readonly kind: 'OptionExplicit'; readonly span: Span }
	| { readonly kind: 'OptionBase'; readonly span: Span; readonly base: 0 | 1 }
	| {
			readonly kind: 'OptionCompare';
			readonly span: Span;
			/** How strings compare: `Binary` by code, `Text` without regard to case. */
			readonly mode: 'Binary' | 'Text' | 'Database';
	  }
	| { readonly kind: 'OptionPrivateModule'; readonly span: Span };

/** `Attribute VB_Name = "Module1"` or `Attribute Proc.VB_UserMemId = 0`. */
export interface AttributeStatement {
	readonly kind: 'AttributeStatement';
	readonly span: Span;
	/** The dotted name as written, `VB_Name` or `Value.VB_UserMemId`. */
	readonly name: string;
	/** The values after `=`, in order (most attributes have one). */
	readonly values: readonly Expression[];
}

/**
 * The kind of a procedure. The three `Property` kinds are written `Property Get`, `Property Let`
 * and `Property Set` in source.
 */
export type ProcedureKind = 'Sub' | 'Function' | 'PropertyGet' | 'PropertyLet' | 'PropertySet';

/** A `Sub`, `Function` or `Property Get/Let/Set` with its body. */
export interface ProcedureDeclaration {
	readonly kind: 'ProcedureDeclaration';
	readonly span: Span;
	/** Which kind of procedure it is. */
	readonly procedureKind: ProcedureKind;
	/** The scope as written; null means Public. */
	readonly scope: 'Public' | 'Private' | 'Friend' | null;
	/** Declared `Static`: every local keeps its value between calls. */
	readonly isStatic: boolean;
	/** The procedure name. */
	readonly name: NameRef;
	/** The parameters, in order. */
	readonly parameters: readonly Parameter[];
	/** The `As` clause of a `Function` or `Property Get`, or null. */
	readonly returnType: AsClause | null;
	/** The statements between the declaration line and `End`, in source order. */
	readonly body: readonly Statement[];
	/** `Attribute Name.VB_*` lines inside the procedure. */
	readonly attributes: readonly AttributeStatement[];
	/** The `End Sub` line, or null when it is missing (a diagnostic says so). */
	readonly endSpan: Span | null;
}

/** What may appear at module level, in source order. */
export type ModuleMember =
	| OptionStatement
	| AttributeStatement
	| VariableDeclaration
	| ConstDeclaration
	| TypeDeclaration
	| EnumDeclaration
	| DeclareStatement
	| EventDeclaration
	| ImplementsStatement
	| DefTypeStatement
	| ProcedureDeclaration;
