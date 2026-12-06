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
import type { MaybeValue } from './async';
import type { CompiledProcedure } from './compile/types';
import type { LibraryDispatch } from './library';
import type { ClassInstance } from './objects/class-instance';
import type { ModuleState } from './module-state';
import type { RunContext } from './run-context';

export interface HostScope {
	/** `options.globals`, by lower-case name. */
	readonly globals: Readonly<Record<string, VbaObject>>;
	readonly globalObject: VbaObject | undefined;
	/** `options.documentObjects`, by lower-case module name. */
	readonly documentObjects: ReadonlyMap<string, VbaObject>;
}

export interface Services {
	readonly program: BoundProgram;
	readonly session: VbaSession;
	readonly host: HostScope;
	readonly library: LibraryDispatch;
	/** The `Err` and `Debug` objects. */
	readonly err: VbaObject;
	readonly debug: VbaObject;
	moduleState(m: BoundModule): ModuleState;
	compiled(p: BoundProcedure): CompiledProcedure;
	/**
	 * Calls a procedure. `args[i]` is the reference for parameter i (null when omitted), `rest` the
	 * ParamArray tail; `instance` is `Me` in a class module.
	 */
	invoke(
		p: BoundProcedure,
		args: readonly (Ref | null)[],
		rest: readonly Value[],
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
	/** Converts an object to what a variable of `type` holds (an interface view, or the instance). */
	castObject(type: StaticType): (v: Value) => Value;
	/** The run a host's call into a VBA object belongs to (a new one outside any run). */
	activeRun(): RunContext;
}
