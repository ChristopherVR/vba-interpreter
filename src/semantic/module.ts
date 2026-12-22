// A bound module: its options, module-level symbols, procedures and, for class and document
// modules, the shape other code sees (public members, default member, events, interfaces).
import type { ModuleKind, ModuleNode } from '../lang/index';
import type { BoundProcedure, PropertyGroup } from './procedure';
import type {
	ConstSymbol,
	DeclareSymbol,
	EnumMemberSymbol,
	EnumSymbol,
	EventSymbol,
	UdtSymbol,
	VariableSymbol,
} from './symbols';
import type { ScalarTypeName } from './types';

/** The `Option` statements of a module, with VBA's defaults for those not written. */
export interface ModuleOptions {
	/** `Option Base` (0 or 1): the default lower bound of arrays declared without one. */
	readonly base: 0 | 1;
	/** `Option Compare Text`. */
	readonly compareText: boolean;
	/** `Option Explicit`: every variable must be declared. */
	readonly explicit: boolean;
	/** `Option Private Module`: public members are not visible outside the project. */
	readonly privateModule: boolean;
}

/** A module-level name: what `ModuleScope` finds for it. */
export type ModuleMemberSymbol =
	| VariableSymbol
	| ConstSymbol
	| EnumSymbol
	| EnumMemberSymbol
	| DeclareSymbol
	| PropertyGroup;

/**
 * One module of a bound program: its options, module-level symbols and procedures, and for class
 * and document modules the shape other code sees (default member, events, interfaces).
 */
export class BoundModule {
	/** The module's `Option` statements. */
	options: ModuleOptions = { base: 0, compareText: false, explicit: false, privateModule: false };
	/** Module variables (`scope` module) or class instance variables (`scope` instance), by slot. */
	readonly variables: VariableSymbol[] = [];
	/** Module constants, in an order where each comes after the constants its value uses. */
	readonly consts: ConstSymbol[] = [];
	/** `Enum` declarations, in source order. */
	readonly enums: EnumSymbol[] = [];
	/** `Type` declarations (user-defined types), in source order. */
	readonly udts: UdtSymbol[] = [];
	/** `Event` declarations of a class module, in source order. */
	readonly events: EventSymbol[] = [];
	/** `Declare` statements (external procedures), in source order. */
	readonly declares: DeclareSymbol[] = [];
	/** Every procedure (each Property accessor separately), in source order. */
	readonly procedures: BoundProcedure[] = [];
	/** Procedures by lower-case name. */
	readonly groups = new Map<string, PropertyGroup>();
	/** Enum member names (lower case) that two Enums of the module share: a use needs its Enum. */
	readonly sharedEnumMembers = new Set<string>();
	/** Every module-level name (lower case). */
	readonly members = new Map<string, ModuleMemberSymbol>();
	/** `DefInt A-Z` and friends: the type of each letter (lower case). */
	readonly defTypes = new Map<string, ScalarTypeName>();
	/** The letters (lower case) of `DefObj`, whose type is not a scalar. */
	readonly defObjects = new Set<string>();
	/** The type `DefInt A-Z` and friends also give names that start with an international letter. */
	defInternational: ScalarTypeName | 'Object' | null = null;
	/** Class modules named by `Implements`. */
	readonly implements: BoundModule[] = [];
	/** The member with `VB_UserMemId = 0` (class modules). */
	defaultMember: PropertyGroup | null = null;
	/** The member with `VB_UserMemId = -4` (`For Each` over an instance). */
	newEnum: PropertyGroup | null = null;
	/** `VB_PredeclaredId = True`: the class has a default instance named like the class. */
	predeclared = false;
	/** Handlers of `WithEvents` variables: the Sub for each variable and event (lower case). */
	readonly eventHandlers = new Map<string, Map<string, BoundProcedure>>();
	/** True when a compile error was found in this module; it cannot run. */
	hasErrors = false;

	constructor(
		/** The module name the host gave. */
		readonly name: string,
		/** Standard, class, document or form module. */
		readonly kind: ModuleKind,
		/** The parsed module. */
		readonly ast: ModuleNode,
		/** Plain Basic was explicitly selected by the host for this module. */
		readonly basic?: boolean,
	) {}

	/** The Sub that handles `<prefix>_<event>` (a document module's `Workbook_Open`). */
	handler(prefix: string, event: string): BoundProcedure | null {
		const group = this.groups.get(`${prefix}_${event}`.toLowerCase());
		return group?.method?.kind === 'Sub' ? group.method : null;
	}

	/** True for modules whose variables live per object (class and form modules). */
	get perInstance(): boolean {
		return this.kind === 'class' || this.kind === 'form';
	}

	/** True for modules whose code runs with a `Me` (class, form and document modules). */
	get hasMe(): boolean {
		return this.kind !== 'standard';
	}
}
