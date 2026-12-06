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

export interface VariableSymbol {
	readonly kind: 'variable';
	readonly id: number;
	readonly name: string;
	readonly scope: VariableScope;
	/** The module that declares it. */
	readonly module: string;
	/** Visible from other modules (`Public`/`Global` at module level). */
	readonly isPublic: boolean;
	readonly type: StaticType;
	/** Array bounds as written (`Dim a(1 To 3, 5)`); empty for `a()`; null when not an array. */
	readonly bounds: readonly ArrayBound[] | null;
	/** `As New Class`: created on first use, and again after `Set x = Nothing`. */
	readonly isNew: boolean;
	readonly withEvents: boolean;
	/** True for an undeclared variable created implicitly (no `Option Explicit`). */
	readonly implicit: boolean;
	/** The index in its storage (see the file comment). */
	readonly slot: number;
	readonly declaration: VariableDeclarator | null;
	readonly usage: UsageFacts;
}

export interface ParamSymbol {
	readonly kind: 'param';
	readonly id: number;
	readonly name: string;
	readonly index: number;
	/** The frame slot (equal to `index`). */
	readonly slot: number;
	readonly passing: 'ByRef' | 'ByVal';
	readonly optional: boolean;
	/** The default of an Optional parameter, a constant expression bound in the module scope. */
	readonly defaultValue: Expression | null;
	readonly paramArray: boolean;
	/** The declared type; `name()` parameters are arrays. */
	readonly type: StaticType;
	readonly declaration: Parameter;
	readonly usage: UsageFacts;
}

export interface ConstSymbol {
	readonly kind: 'const';
	readonly id: number;
	readonly name: string;
	readonly module: string;
	/** The procedure for a local `Const`, else null. */
	readonly procedure: string | null;
	readonly isPublic: boolean;
	/** The declared type, or null when the type comes from the value. */
	readonly type: StaticType | null;
	readonly value: Expression;
	readonly declaration: ConstDeclaration;
	readonly nameRef: NameRef;
}

export interface EnumMemberSymbol {
	readonly kind: 'enumMember';
	readonly id: number;
	readonly name: string;
	readonly enumName: string;
	readonly module: string;
	/** The value expression; null means one more than `previous` (or 0 for the first member). */
	readonly value: Expression | null;
	readonly previous: EnumMemberSymbol | null;
	readonly isPublic: boolean;
}

export interface EnumSymbol {
	readonly kind: 'enum';
	readonly id: number;
	readonly name: string;
	readonly module: string;
	readonly isPublic: boolean;
	readonly members: readonly EnumMemberSymbol[];
	readonly declaration: EnumDeclaration;
}

export interface UdtFieldSymbol {
	readonly name: string;
	readonly type: StaticType;
	/** Array bounds of an array field; null when not an array. */
	readonly bounds: readonly ArrayBound[] | null;
}

export interface UdtSymbol {
	readonly kind: 'udt';
	readonly id: number;
	readonly name: string;
	readonly module: string;
	readonly isPublic: boolean;
	/** Filled in once every type of the project is known (a field may name a later Type). */
	readonly fields: UdtFieldSymbol[];
	readonly declaration: TypeDeclaration;
}

export interface EventSymbol {
	readonly kind: 'event';
	readonly id: number;
	readonly name: string;
	readonly module: string;
	readonly parameters: readonly Parameter[];
	readonly declaration: EventDeclaration;
}

/** A `Declare` statement: kept so calls bind, but executors refuse to call it (error 445). */
export interface DeclareSymbol {
	readonly kind: 'declare';
	readonly id: number;
	readonly name: string;
	readonly module: string;
	readonly isPublic: boolean;
	readonly declaration: DeclareStatement;
}

/** Hands out program-wide unique ids. */
export class IdSource {
	private next = 1;
	take(): number {
		return this.next++;
	}
}
