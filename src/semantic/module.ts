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

export interface ModuleOptions {
	/** `Option Base` (0 or 1): the default lower bound of arrays declared without one. */
	readonly base: 0 | 1;
	/** `Option Compare Text`. */
	readonly compareText: boolean;
	readonly explicit: boolean;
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

export class BoundModule {
	options: ModuleOptions = { base: 0, compareText: false, explicit: false, privateModule: false };
	/** Module variables (`scope` module) or class instance variables (`scope` instance), by slot. */
	readonly variables: VariableSymbol[] = [];
	/** Module constants, in an order where each comes after the constants its value uses. */
	readonly consts: ConstSymbol[] = [];
	readonly enums: EnumSymbol[] = [];
	readonly udts: UdtSymbol[] = [];
	readonly events: EventSymbol[] = [];
	readonly declares: DeclareSymbol[] = [];
	readonly procedures: BoundProcedure[] = [];
	/** Procedures by lower-case name. */
	readonly groups = new Map<string, PropertyGroup>();
	/** Every module-level name (lower case). */
	readonly members = new Map<string, ModuleMemberSymbol>();
	/** `DefInt A-Z` and friends: letter (lower case) -> type. */
	readonly defTypes = new Map<string, ScalarTypeName>();
	/** Class modules named by `Implements`. */
	readonly implements: BoundModule[] = [];
	/** The member with `VB_UserMemId = 0` (class modules). */
	defaultMember: PropertyGroup | null = null;
	/** The member with `VB_UserMemId = -4` (`For Each` over an instance). */
	newEnum: PropertyGroup | null = null;
	/** `VB_PredeclaredId = True`: the class has a default instance named like the class. */
	predeclared = false;
	/** Handlers of `WithEvents` variables: variable (lower case) -> event (lower case) -> Sub. */
	readonly eventHandlers = new Map<string, Map<string, BoundProcedure>>();
	/** True when a compile error was found in this module; it cannot run. */
	hasErrors = false;

	constructor(
		readonly name: string,
		readonly kind: ModuleKind,
		readonly ast: ModuleNode,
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
