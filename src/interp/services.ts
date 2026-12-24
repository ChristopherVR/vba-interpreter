// What compiled code and runtime objects ask of the interpreter. `InterpreterCore` implements it;
// the interface keeps the compile and object modules independent of the core's construction.
import type { Ref, UdtType, Value, VbaObject, VbaSession } from '../runtime/index';
import type {
	BoundModule,
	BoundProcedure,
	BoundProgram,
	ConstSymbol,
	EnumMemberSymbol,
	StaticType,
	UdtSymbol,
} from '../semantic/index';
import type { MaybePromise, MaybeValue } from './async';
import type { AssignmentStatement } from '../lang/index';
import type { CompiledProcedure, Eval } from './compile/types';
import type { DebugSettings } from './debugger';
import type { FormInstances } from './form-instances';
import type { LibraryDispatch } from './library';
import type { DataStructs } from './objects/data-structs';
import type { ClassInstance } from './objects/class-instance';
import type { Fields } from './objects/fields';
import type { UserForms } from './user-forms';
import type { ModuleState } from './module-state';
import type { RunContext, Terminable } from './run-context';

/** A document notification produced by an asynchronous host statement. */
export interface HostEvent {
	readonly module: string;
	readonly event: string;
	readonly args: readonly Value[];
	/** A named event source on the bound document, for example a form control. */
	readonly prefix?: string;
	/** Wait for another notification before the original statement returns. */
	readonly next?: () => Promise<HostEvent | undefined>;
}

export interface HostScope {
	readonly debugger?: DebugSettings;
	readonly lazyUserForms: readonly string[];
	readonly unloadUserForm?: (module: string, form: VbaObject) => MaybePromise<boolean>;
	readonly createUserForm?: (
		module: string,
		form: VbaObject,
	) => MaybePromise<VbaObject | undefined>;
	readonly dataStructs: DataStructs;
	readonly takeHostEvents?: () => readonly HostEvent[];
	/** `options.globals`, by lower-case name. */
	readonly globals: ReadonlyMap<string, VbaObject>;
	readonly globalObject: VbaObject | undefined;
	/** `options.documentObjects`, by lower-case module name. */
	readonly documentObjects: ReadonlyMap<string, VbaObject>;
}

export interface Services {
	readonly forms: UserForms;
	readonly formInstances: FormInstances;
	readonly program: BoundProgram;
	readonly session: VbaSession;
	readonly host: HostScope;
	readonly library: LibraryDispatch;
	/** A class's public variables, and what a member's result does with arguments. */
	readonly fields: Fields;
	/** The `Err` and `Debug` objects. */
	readonly err: VbaObject;
	readonly debug: VbaObject;
	moduleState(m: BoundModule): ModuleState;
	compiled(p: BoundProcedure): CompiledProcedure;
	/** Compiles a debugger's watch or assignment in the scope of a procedure. */
	watch(p: BoundProcedure, s: AssignmentStatement, kind: 'value' | 'assign'): Eval;
	/**
	 * Calls a procedure. `args[i]` is the reference for parameter i (null when omitted), `rest` the
	 * ParamArray tail; `instance` is `Me` in a class module.
	 */
	invoke(
		p: BoundProcedure,
		args: readonly (Ref | null)[],
		rest: readonly (Ref | null)[],
		instance: ClassInstance | null,
		run: RunContext,
	): MaybeValue;
	constValue(c: ConstSymbol): Value;
	enumValue(e: EnumMemberSymbol): Value;
	udtType(u: UdtSymbol): UdtType;
	/** `New Class`: a new instance (Class_Initialize has run), or a host-creatable object. */
	createObject(type: StaticType, run: RunContext): MaybeValue;
	/** The default instance of a class with `VB_PredeclaredId`. */
	defaultInstance(m: BoundModule, run: RunContext): MaybeValue;
	/** Lets go of a form's default instance (Unload). */
	dropDefault(o: ClassInstance): void;
	/** Converts an object to what a variable of `type` holds (an interface view, or the instance). */
	castObject(type: StaticType): (v: Value) => Value;
	/** As `enter`, for an event of a form the run may be waiting on (a modal Show). */
	enterModal<T>(
		waiting: () => boolean,
		work: (run: RunContext) => MaybePromise<T>,
		halted: T,
	): MaybePromise<T>;
	/** The run in progress (compile-time constant evaluation outside a run gets a fresh one). */
	activeRun(): RunContext;
	/**
	 * A host's call into an object of the program: joins the run in progress, or runs as a
	 * callback run of its own (see `RunScheduler.enter`).
	 */
	enter<T>(work: (run: RunContext) => MaybePromise<T>, halted: T): MaybePromise<T>;
	/** An object's last counted reference went: queue its Class_Terminate. */
	lastReleased(o: Terminable): void;
	/** Connected WithEvents variables (`End`, Reset and dispose disconnect them). */
	readonly connections: Set<{ detach(): void }>;
}
