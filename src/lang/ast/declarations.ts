import type { Span } from '../span';
import type { Expression, NameRef, TypeRef } from './expressions';
import type { Statement } from './statements';

/** `As [New] Type [* length]`, with `()` for an array return type. */
export interface AsClause {
	readonly kind: 'AsClause';
	readonly span: Span;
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
	readonly lower: Expression | null;
	readonly upper: Expression;
}

/** The parenthesised dimensions after a name. An empty list is a dynamic array `a()`. */
export interface ArrayDimensions {
	readonly kind: 'ArrayDimensions';
	readonly span: Span;
	readonly bounds: readonly ArrayBound[];
}

export type Scope = 'Public' | 'Private' | 'Global' | 'Friend';

/** One name of a `Dim`, `Private`, `Public`, `Global` or `Static` statement. */
export interface VariableDeclarator {
	readonly kind: 'VariableDeclarator';
	readonly span: Span;
	readonly name: NameRef;
	readonly withEvents: boolean;
	readonly dimensions: ArrayDimensions | null;
	readonly asClause: AsClause | null;
}

/** `Dim`, `Static`, or a module-level `Private`/`Public`/`Global` variable declaration. */
export interface VariableDeclaration {
	readonly kind: 'VariableDeclaration';
	readonly span: Span;
	readonly keyword: 'Dim' | 'Static' | 'Private' | 'Public' | 'Global';
	readonly declarators: readonly VariableDeclarator[];
}

export interface ConstantDeclarator {
	readonly kind: 'ConstantDeclarator';
	readonly span: Span;
	readonly name: NameRef;
	readonly asClause: AsClause | null;
	readonly value: Expression;
}

/** `[scope] Const a [As T] = value, ...`. */
export interface ConstDeclaration {
	readonly kind: 'ConstDeclaration';
	readonly span: Span;
	readonly scope: Scope | null;
	readonly declarators: readonly ConstantDeclarator[];
}

export interface TypeMember {
	readonly kind: 'TypeMember';
	readonly span: Span;
	readonly name: NameRef;
	readonly dimensions: ArrayDimensions | null;
	readonly asClause: AsClause | null;
}

/** A user-defined type: `[scope] Type Name ... End Type`. */
export interface TypeDeclaration {
	readonly kind: 'TypeDeclaration';
	readonly span: Span;
	readonly scope: Scope | null;
	readonly name: NameRef;
	readonly members: readonly TypeMember[];
}

export interface EnumMember {
	readonly kind: 'EnumMember';
	readonly span: Span;
	readonly name: NameRef;
	readonly value: Expression | null;
}

/** `[scope] Enum Name ... End Enum`. */
export interface EnumDeclaration {
	readonly kind: 'EnumDeclaration';
	readonly span: Span;
	readonly scope: Scope | null;
	readonly name: NameRef;
	readonly members: readonly EnumMember[];
}

/** One parameter of a procedure, event or `Declare`. */
export interface Parameter {
	readonly kind: 'Parameter';
	readonly span: Span;
	readonly name: NameRef;
	readonly optional: boolean;
	/** The passing mode as written; null means the default, ByRef. */
	readonly passing: 'ByVal' | 'ByRef' | null;
	readonly paramArray: boolean;
	/** `name()`: the parameter is an array. */
	readonly isArray: boolean;
	readonly asClause: AsClause | null;
	readonly defaultValue: Expression | null;
}

/** `[scope] Declare [PtrSafe] Sub|Function name [CDecl] Lib "lib" [Alias "alias"] (...)`. */
export interface DeclareStatement {
	readonly kind: 'DeclareStatement';
	readonly span: Span;
	readonly scope: Scope | null;
	readonly ptrSafe: boolean;
	readonly cdecl: boolean;
	readonly procedureKind: 'Sub' | 'Function';
	readonly name: NameRef;
	readonly lib: string;
	readonly alias: string | null;
	readonly parameters: readonly Parameter[];
	readonly returnType: AsClause | null;
}

/** `[Public] Event Name(params)`. */
export interface EventDeclaration {
	readonly kind: 'EventDeclaration';
	readonly span: Span;
	readonly scope: Scope | null;
	readonly name: NameRef;
	readonly parameters: readonly Parameter[];
}

/** `Implements Interface`. */
export interface ImplementsStatement {
	readonly kind: 'ImplementsStatement';
	readonly span: Span;
	readonly type: TypeRef;
}

/** A letter range of a `DefType` statement: `A-Z` or `S`. */
export interface LetterRange {
	readonly kind: 'LetterRange';
	readonly span: Span;
	readonly from: string;
	readonly to: string;
}

/** `DefInt A-Z` and the other `DefType` statements. */
export interface DefTypeStatement {
	readonly kind: 'DefTypeStatement';
	readonly span: Span;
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
	readonly ranges: readonly LetterRange[];
}

export type OptionStatement =
	| { readonly kind: 'OptionExplicit'; readonly span: Span }
	| { readonly kind: 'OptionBase'; readonly span: Span; readonly base: 0 | 1 }
	| {
			readonly kind: 'OptionCompare';
			readonly span: Span;
			readonly mode: 'Binary' | 'Text' | 'Database';
	  }
	| { readonly kind: 'OptionPrivateModule'; readonly span: Span };

/** `Attribute VB_Name = "Module1"` or `Attribute Proc.VB_UserMemId = 0`. */
export interface AttributeStatement {
	readonly kind: 'AttributeStatement';
	readonly span: Span;
	/** The dotted name as written, `VB_Name` or `Value.VB_UserMemId`. */
	readonly name: string;
	readonly values: readonly Expression[];
}

export type ProcedureKind = 'Sub' | 'Function' | 'PropertyGet' | 'PropertyLet' | 'PropertySet';

/** A `Sub`, `Function` or `Property Get/Let/Set` with its body. */
export interface ProcedureDeclaration {
	readonly kind: 'ProcedureDeclaration';
	readonly span: Span;
	readonly procedureKind: ProcedureKind;
	/** The scope as written; null means Public. */
	readonly scope: 'Public' | 'Private' | 'Friend' | null;
	readonly isStatic: boolean;
	readonly name: NameRef;
	readonly parameters: readonly Parameter[];
	readonly returnType: AsClause | null;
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
