// What each name in the program refers to ([MS-VBAL] 5.6.10 simple and member access
// expressions, 5.6.13 index expressions). The binder records a `Binding` for every `Name`, `Me`,
// `MemberAccess`, `DictionaryAccess` and `CallOrIndex` node, an `Invocation` for every
// `CallOrIndex` and call statement, and a `WithRef` for every `.member` inside a `With` block.
// Executors switch on `kind` and never resolve names themselves.
import type {
	Argument,
	AssignmentStatement,
	Expression,
	Statement,
	WithStatement,
} from '../lang/index';
import type { LibraryConstant, LibraryFunction, LibraryObject } from './library/index';
import type { BoundModule } from './module';
import type { BoundProcedure, PropertyGroup } from './procedure';
import type {
	ConstSymbol,
	DeclareSymbol,
	EnumMemberSymbol,
	EnumSymbol,
	ParamSymbol,
	UdtFieldSymbol,
	VariableSymbol,
} from './symbols';
import type { StaticType } from './types';

/**
 * What a name, `Me`, member access, `!` access or call refers to. Every variant has a `kind`
 * discriminant; `symbol`, `entry` and `module` name the declaration it resolved to.
 */
export type Binding =
	/** A local, Static local, module or class-instance variable (also another module's Public one). */
	| { readonly kind: 'variable'; readonly symbol: VariableSymbol }
	| { readonly kind: 'param'; readonly symbol: ParamSymbol }
	/** Inside a Function or Property Get, its own name without arguments: the return value. */
	| { readonly kind: 'result'; readonly symbol: VariableSymbol; readonly procedure: BoundProcedure }
	| { readonly kind: 'const'; readonly symbol: ConstSymbol }
	| { readonly kind: 'enumMember'; readonly symbol: EnumMemberSymbol }
	/** An Enum's name used as a qualifier (`Colors.Red` binds the member access). */
	| { readonly kind: 'enum'; readonly symbol: EnumSymbol }
	/**
	 * A procedure of the project: a Sub or Function, or the Property Get/Let/Set group of a name.
	 * `receiver` says where `Me` comes from: `none` (standard module), `self` (the caller's own
	 * instance, an unqualified call inside a class or document module) or `object` (the member
	 * access's object).
	 */
	| {
			readonly kind: 'procedure';
			/** The procedures of that name. */
			readonly group: PropertyGroup;
			/** Where `Me` comes from, as described above. */
			readonly receiver: 'none' | 'self' | 'object';
	  }
	| { readonly kind: 'declare'; readonly symbol: DeclareSymbol }
	| { readonly kind: 'libraryFunction'; readonly entry: LibraryFunction }
	| { readonly kind: 'libraryConstant'; readonly entry: LibraryConstant }
	/** `Err`, `Debug` or the `VBA` qualifier. */
	| { readonly kind: 'libraryObject'; readonly entry: LibraryObject }
	/** A module name used as a qualifier (`Module2.Foo`). */
	| { readonly kind: 'module'; readonly module: BoundModule }
	/** The project's own name used as a qualifier (`VBAProject.Module2.Foo`). */
	| { readonly kind: 'project'; readonly name: string }
	/** A class module's name in `New`, `TypeOf`, `As` (the class itself, not an instance). */
	| { readonly kind: 'class'; readonly module: BoundModule }
	/** A host object from `options.globals` (`Application`, `ThisWorkbook`). */
	| { readonly kind: 'hostGlobal'; readonly name: string }
	/** A document module's name: the host object it extends (`Sheet1.Range(...)`, `ThisWorkbook.Foo`). */
	| { readonly kind: 'documentObject'; readonly module: BoundModule }
	/** `Me`: the class instance, or the host object of a document module. */
	| { readonly kind: 'me'; readonly module: BoundModule }
	/**
	 * A name declared nowhere, resolved at run time: first a member of the document module's host
	 * object (in a document module), then a member of `options.globalObject`; a 438 from both means
	 * the implicit local `fallback` (Empty until assigned), or error "Variable not defined" when
	 * `fallback` is null (Option Explicit).
	 */
	| {
			readonly kind: 'dynamic';
			/** The name as written. */
			readonly name: string;
			/** Whether the document module's host object is searched first. */
			readonly document: boolean;
			/** The implicit local used when no object has the name; null under Option Explicit. */
			readonly fallback: VariableSymbol | null;
	  }
	/** An implicitly declared local (no Option Explicit, no dynamic scope). */
	| { readonly kind: 'implicit'; readonly symbol: VariableSymbol }
	/** A member of an object only known at run time (`obj.Name`, `rng.Value`, `col!key`). */
	| {
			readonly kind: 'member';
			/** The member name as written. */
			readonly name: string;
			/** The static type of the object expression. */
			readonly objectType: StaticType;
			/** `obj!key`: the default member called with the key as a String. */
			readonly dictionary: boolean;
	  }
	/** A field of a UDT value (`p.X`, `arr(1).Name`). */
	| { readonly kind: 'udtField'; readonly field: UdtFieldSymbol; readonly index: number }
	/** A member of the `Err` object (`Err.Number`, `Err.Raise`). */
	| { readonly kind: 'errMember'; readonly name: string }
	/** `Debug.Assert`, `Debug.Print` called as a method. */
	| { readonly kind: 'debugMember'; readonly name: string }
	/** Could not be bound; a diagnostic was reported. Executing it raises the diagnostic's error. */
	| { readonly kind: 'unresolved'; readonly name: string; readonly number: number };

/** How one argument reaches the parameter it is matched to. */
export type ArgumentPassing =
	/** A reference to the caller's variable, element or field: the callee's writes reach it. */
	| 'ref'
	/** A ByRef parameter given an expression, a property or a parenthesised variable: a temporary. */
	| 'temp'
	/** A ByVal parameter: the value. */
	| 'value';

/** One argument of a call, matched to its parameter. */
export interface BoundArgument {
	/** The argument expression; null when the optional parameter was omitted. */
	readonly expression: Expression | null;
	/** How the argument reaches the parameter. */
	readonly passing: ArgumentPassing;
}

/**
 * Arguments matched to a compiled procedure's or library function's parameters: `params[i]` is
 * the argument for parameter i (named arguments placed, omitted optionals null), `rest` the
 * ParamArray tail.
 */
export interface CallSite {
	/** One entry per declared parameter (ParamArray excluded): the argument, or null if omitted. */
	readonly params: readonly (BoundArgument | null)[];
	/** The ParamArray tail; null where an argument was omitted (`F(1, , 3)`: Missing). */
	readonly rest: readonly (Expression | null)[];
	/** How each argument of a procedure's `rest` is passed: 'ref' for the caller's own variable. */
	readonly restPassing?: readonly ArgumentPassing[];
}

/**
 * What a `CallOrIndex` node or a call statement does:
 * - `call`: a compiled procedure (with `site`) or a `Declare` (refused at run time);
 * - `library`: a library function (with `site`);
 * - `index`: an element of an array known statically (`a(1)` where `a` is declared as an array);
 * - `dynamic`: decided at run time: an array element when the value is an array, else the default
 *   member of the object called with the arguments (Variants, objects, the result of a call);
 * - `member`: a method or indexed property of a run-time object (`obj.Item(1)`, `col.Add x`).
 */
export type Invocation =
	| {
			readonly kind: 'call';
			/** The procedures called. */
			readonly group: PropertyGroup;
			/** The arguments, matched to the parameters. */
			readonly site: CallSite;
			/**
			 * The procedure takes no arguments but was given some (`Items(1)` with `Property Get
			 * Items()`): call it with none, then index its result (an array element or the default
			 * member) with the arguments, which are bound as values.
			 */
			readonly indexResult?: boolean;
			/** `F(1) = x`: the value goes to the default member of the object the call returns. */
			readonly throughResult?: boolean;
	  }
	| { readonly kind: 'declare'; readonly symbol: DeclareSymbol }
	| {
			readonly kind: 'library';
			readonly entry: LibraryFunction;
			readonly site: CallSite;
			/** Array and DimArray use the module's Option Base, except that VBA.Array always starts at 0. */
			readonly arrayBase?: 0 | 1;
			/**
			 * `Len`/`LenB` of a variable declared with a non-String scalar type: the VT whose size
			 * in bytes the call returns (`lenOfType` of the runtime) instead of the text's length.
			 */
			readonly typedLength?: number;
			/**
			 * A `conversion` (CDate, CLng, ...) whose argument is a literal, a constant or of a declared
			 * non-Variant type: pass `typed` true to the runtime export (out of range raises 6, not 13).
			 */
			readonly typedArgument?: boolean;
	  }
	| { readonly kind: 'index'; readonly elementType: StaticType }
	/** `whole` marks a declared array written `a()`: the array itself, without an index. */
	| { readonly kind: 'dynamic'; readonly whole?: true }
	| { readonly kind: 'member'; readonly name: string };

/** A `With` block: its id (unique in the procedure), depth and the static type of its subject. */
export interface WithBlock {
	/** Its index in the procedure's `withBlocks`. */
	readonly id: number;
	/** How many `With` blocks enclose it: 0 for an outermost one. */
	readonly depth: number;
	/** The `With` statement. */
	readonly statement: WithStatement;
	/** The static type of the `With` object. */
	readonly subjectType: StaticType;
}

/** The node kinds that carry a `Binding`. */
export type BoundNode = Expression;
/** The node kinds that carry an `Invocation`: `CallOrIndex` expressions and call statements. */
export type InvokedNode = Expression | Statement;
/** The arguments of an invocation, as written. */
export type ArgumentList = readonly Argument[];

/**
 * Plain Basic allows a bare assignment to bind an object reference in a scalar,
 * an array element or a record field. A dynamic name qualifies when it has an implicit
 * local fallback. The two explicit VBA assignment forms are unchanged.
 */
export function basicAssignment(
	module: BoundModule,
	statement: AssignmentStatement,
	binding: Binding | undefined,
	invocation?: Invocation,
): 'object' | 'variant' | undefined {
	if (!module.basic || statement.assignment !== 'Let' || statement.explicitLet) return;
	if (statement.target.kind === 'CallOrIndex') {
		if (invocation?.kind !== 'index') return;
		const element = invocation.elementType.kind;
		return element === 'object' || element === 'variant' ? element : undefined;
	}
	if (statement.target.kind !== 'Name' && statement.target.kind !== 'MemberAccess') return;
	let kind: StaticType['kind'] | undefined;
	switch (binding?.kind) {
		case 'udtField':
			kind = binding.field.type.kind;
			break;
		case 'dynamic':
			kind = binding.fallback?.type.kind;
			break;
		case 'variable':
		case 'param':
		case 'implicit':
		case 'result':
			kind = binding.symbol.type.kind;
	}
	if (kind === 'object' || kind === 'variant') return kind;
}
