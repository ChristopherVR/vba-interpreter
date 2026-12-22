// The declared entities of a project ([MS-VBAL] 5.2, 5.3): variables, parameters, constants,
// enums, user-defined types, events and Declare statements. Every symbol has a program-wide unique
// `id`. Variables and parameters also carry a `slot`: their index in the storage that holds them
// (the procedure frame for locals and parameters, the static store for Static locals, the module
// or class instance for module variables), so executors can use arrays instead of name lookups.
import type {
	ArrayBound,
	ConstDeclaration,
	DeclareStatement,
	EnumDeclaration,
	EventDeclaration,
	Expression,
	NameRef,
	Parameter,
	TypeDeclaration,
	VariableDeclarator,
} from '../lang/index';
import type { StaticType } from './types';

/**
 * Where a variable lives: `local` in the frame, `static` in the procedure's static store (per
 * instance in a class module), `module` once per standard or document module, `instance` once per
 * object of a class module, `result` the return value of a Function or Property Get.
 */
export type VariableScope = 'local' | 'static' | 'module' | 'instance' | 'result';

/** How a variable is used, collected while binding (both executors use it to optimise). */
export class UsageFacts {
	/** Read anywhere. */
	read = false;
	/** Assigned with Let (`x = ...`). */
	letWritten = false;
	/** Assigned with Set. */
	setWritten = false;
	/** A For or For Each counter. */
	forCounter = false;
	/** ReDim or Erase target. */
	redimmed = false;
	/** An element or field of it is written (`a(1) = ...`, `u.x = ...`). */
	partWritten = false;
	/** Target of `Mid(x, ...) =`, `LSet` or `RSet`. */
	stringStatement = false;
	/** Passed ByRef (as a variable reference) to a procedure that may write it. */
	passedByRef = false;

	/** True when any of the write facts above is set. */
	get written(): boolean {
		return (
			this.letWritten ||
			this.setWritten ||
			this.forCounter ||
			this.redimmed ||
			this.partWritten ||
			this.stringStatement ||
			this.passedByRef
		);
	}
}

/** A variable: a local, a Static local, a module or instance variable, or a function result. */
export interface VariableSymbol {
	/** Marks a variable symbol. */
	readonly kind: 'variable';
	/** Unique in the program. */
	readonly id: number;
	/** The name, as declared. */
	readonly name: string;
	/** Where the variable lives. */
	readonly scope: VariableScope;
	/** The module that declares it. */
	readonly module: string;
	/** Visible from other modules (`Public`/`Global` at module level). */
	readonly isPublic: boolean;
	/** The declared type (for an array, the array type). */
	readonly type: StaticType;
	/** Array bounds as written (`Dim a(1 To 3, 5)`); empty for `a()`; null when not an array. */
	readonly bounds: readonly ArrayBound[] | null;
	/** `As New Class`: created on first use, and again after `Set x = Nothing`. */
	readonly isNew: boolean;
	/** Declared `WithEvents`: its `name_Event` Subs handle the object's events. */
	readonly withEvents: boolean;
	/** True for an undeclared variable created implicitly (no `Option Explicit`). */
	readonly implicit: boolean;
	/** The index in its storage (see the file comment). */
	readonly slot: number;
	/** Its declarator; null for a function result or an implicit variable. */
	readonly declaration: VariableDeclarator | null;
	/** How the body uses it. */
	readonly usage: UsageFacts;
}

/** A parameter of a procedure. */
export interface ParamSymbol {
	/** Marks a parameter symbol. */
	readonly kind: 'param';
	/** Unique in the program. */
	readonly id: number;
	/** The name, as declared. */
	readonly name: string;
	/** Its 0-based position in the parameter list. */
	readonly index: number;
	/** The frame slot (equal to `index`). */
	readonly slot: number;
	/** How it is passed: `ByRef` when the declaration says neither. */
	readonly passing: 'ByRef' | 'ByVal';
	/** Declared `Optional`. */
	readonly optional: boolean;
	/** The default of an Optional parameter, a constant expression bound in the module scope. */
	readonly defaultValue: Expression | null;
	/** Declared `ParamArray`: it collects the remaining arguments. */
	readonly paramArray: boolean;
	/** The declared type; `name()` parameters are arrays. */
	readonly type: StaticType;
	/** Its AST node. */
	readonly declaration: Parameter;
	/** How the body uses it. */
	readonly usage: UsageFacts;
}

/** A constant declared with `Const`, at module level or in a procedure. */
export interface ConstSymbol {
	/** Marks a constant symbol. */
	readonly kind: 'const';
	/** Unique in the program. */
	readonly id: number;
	/** The name, as declared. */
	readonly name: string;
	/** The module that declares it. */
	readonly module: string;
	/** The procedure for a local `Const`, else null. */
	readonly procedure: string | null;
	/** Visible from other modules (`Public Const` in a standard module). */
	readonly isPublic: boolean;
	/** The declared type, or null when the type comes from the value. */
	readonly type: StaticType | null;
	/** The value expression, a constant expression. */
	readonly value: Expression;
	/** The `Const` statement that declares it. */
	readonly declaration: ConstDeclaration;
	/** The name as written in that statement. */
	readonly nameRef: NameRef;
}

/** A member of an `Enum`. */
export interface EnumMemberSymbol {
	/** Marks an enum member symbol. */
	readonly kind: 'enumMember';
	/** Unique in the program. */
	readonly id: number;
	/** The member name, as declared. */
	readonly name: string;
	/** The name of the `Enum` it belongs to. */
	readonly enumName: string;
	/** The module that declares the `Enum`. */
	readonly module: string;
	/** The value expression; null means one more than `previous` (or 0 for the first member). */
	readonly value: Expression | null;
	/** The member before it in the `Enum`, or null for the first. */
	readonly previous: EnumMemberSymbol | null;
	/** Visible from other modules, as its `Enum` is. */
	readonly isPublic: boolean;
}

/** An `Enum` declaration. */
export interface EnumSymbol {
	/** Marks an enum symbol. */
	readonly kind: 'enum';
	/** Unique in the program. */
	readonly id: number;
	/** The name, as declared. */
	readonly name: string;
	/** The module that declares it. */
	readonly module: string;
	/** Visible from other modules (an `Enum` is public unless declared `Private`). */
	readonly isPublic: boolean;
	/** Its members, in source order. */
	readonly members: readonly EnumMemberSymbol[];
	/** Its AST node. */
	readonly declaration: EnumDeclaration;
}

/** A field of a user-defined type. */
export interface UdtFieldSymbol {
	/** The field name, as declared. */
	readonly name: string;
	/** The field's type (for an array field, the array type). */
	readonly type: StaticType;
	/** Array bounds of an array field; null when not an array. */
	readonly bounds: readonly ArrayBound[] | null;
	/** `As New Class`: the object is created on first use. */
	readonly isNew?: boolean;
}

/** A user-defined type, declared with `Type ... End Type`. */
export interface UdtSymbol {
	/** Marks a user-defined type symbol. */
	readonly kind: 'udt';
	/** Unique in the program. */
	readonly id: number;
	/** The name, as declared. */
	readonly name: string;
	/** The module that declares it. */
	readonly module: string;
	/** Visible from other modules (a `Type` is public unless declared `Private`). */
	readonly isPublic: boolean;
	/** Filled in once every type of the project is known (a field may name a later Type). */
	readonly fields: UdtFieldSymbol[];
	/** Its AST node. */
	readonly declaration: TypeDeclaration;
}

/** An `Event` declared in a class module, raised with `RaiseEvent`. */
export interface EventSymbol {
	/** Marks an event symbol. */
	readonly kind: 'event';
	/** Unique in the program. */
	readonly id: number;
	/** The event name, as declared. */
	readonly name: string;
	/** The class module that declares it. */
	readonly module: string;
	/** The event's parameters, as written. */
	readonly parameters: readonly Parameter[];
	/** Its AST node. */
	readonly declaration: EventDeclaration;
}

/** A `Declare` statement: kept so calls bind, but executors refuse to call it (error 445). */
export interface DeclareSymbol {
	/** Marks a `Declare` symbol. */
	readonly kind: 'declare';
	/** Unique in the program. */
	readonly id: number;
	/** The procedure name, as declared. */
	readonly name: string;
	/** The module that declares it. */
	readonly module: string;
	/** Visible from other modules (not declared `Private`). */
	readonly isPublic: boolean;
	/** Its parameters as declared (`As Any` is Variant). */
	readonly params: readonly DeclareParam[];
	/** The declared result of a `Function`; null for a `Sub`. */
	readonly returns: StaticType | null;
	/** Its AST node. */
	readonly declaration: DeclareStatement;
}

/** A parameter of a `Declare` statement. */
export interface DeclareParam {
	readonly name: string;
	readonly byVal: boolean;
	readonly optional: boolean;
	readonly paramArray: boolean;
	readonly type: StaticType;
}

/** Hands out program-wide unique ids. */
export class IdSource {
	private next = 1;
	take(): number {
		return this.next++;
	}
}
