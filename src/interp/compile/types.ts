// What the compiler produces: closures over a `Frame` for expressions, references and statements,
// and the instruction list of a procedure. No source text is generated or evaluated.
import { VbaRuntimeError, type Ref, type Value } from '../../runtime/index';
import type { BoundProcedure } from '../../semantic/index';
import type { MaybePromise, MaybeValue } from '../async';
import type { Frame } from '../frame';
import type { CompileContext } from './context';
import type {
	Argument,
	DictionaryAccess,
	Expression,
	MemberAccess,
	Statement,
} from '../../lang/index';
import type { DynamicNames } from './dynamic';

/** Evaluates an expression. */
export type Eval = (f: Frame) => MaybeValue;
/** Evaluates a reference to storage (a variable, element or field). */
export type RefEval = (f: Frame) => MaybePromise<Ref>;
/** Runs one instruction: undefined continues with the next, a number jumps to that instruction. */
export type Step = (f: Frame) => MaybePromise<number | undefined>;

export interface Instr {
	readonly run: Step;
	/** First instruction of a source statement, when debugging. */
	sequence?: 'statement' | 'stop';
	/** The 1-based source line of the statement, for error reports. */
	readonly line: number;
	readonly column: number;
	/** Where Resume Next continues after an error here, when not the next instruction. */
	skip?: { readonly pc: number };
}

/** Builds the storage of a local, Static local or result when a frame starts. */
export type CellFactory = () => Ref;

export interface CompiledProcedure {
	readonly bound: BoundProcedure;
	readonly code: readonly Instr[];
	/** Locals in slot order (after the parameters and the result slot). */
	readonly locals: readonly CellFactory[];
	readonly statics: readonly CellFactory[];
	readonly result: CellFactory | null;
	/** Per parameter: the storage of a ByVal (or temporary) argument, typed as declared. */
	readonly params: readonly ParamPlan[];
}

export interface ParamPlan {
	/** Shares the caller's reference (ByRef given a variable). */
	readonly byRef: boolean;
	readonly optional: boolean;
	readonly paramArray: boolean;
	/** A cell of the declared type holding `value`. */
	readonly cell: CellFactory;
	/** What a scalar or object parameter stores, as a `VarType`: undefined for any other type. */
	readonly stores: number | undefined;
	/** Stores a scalar in a `ScalarCell` (a `String * n` does not). */
	readonly scalar: boolean;
	/** Declared as a Variant. */
	readonly variant: boolean;
	/** Refuses (error 13) an object that a ByRef parameter of a class type cannot hold. */
	readonly check: ((v: Value) => unknown) | null;
	/** The value of an omitted Optional parameter (its default, Missing or the type's default). */
	readonly omitted: Value | null;
}

/** How a member is used: read, called as a statement, or assigned with Let or Set. */
export type Access = 'get' | 'call' | 'let' | 'set';

/**
 * The expression compiler as the satellite modules (names, calls, references, stores) see it, so
 * they reach each other through it rather than importing each other.
 */
export interface Compiler {
	readonly ctx: CompileContext;
	value(e: Expression): Eval;
	scalar(e: Expression): Eval;
	ref(e: Expression): RefEval;
	/** A variable, element or record field: passed by reference to late-bound members. */
	isVariable(e: Expression): boolean;
	/** A call or index (`node` carries the invocation). */
	invoke(
		node: Expression | Statement,
		target: Expression,
		args: readonly Argument[],
		access: Access,
	): Eval;
	/** The object of a member access: its qualifier, or the subject of the enclosing With. */
	qualifier(e: MemberAccess | DictionaryAccess): Eval;
	/** Calls compiled to run ahead of the expression that is being compiled. */
	readonly hoisted: Map<Expression, Eval>;
	/** The run-time resolution of an undeclared name (see `dynamic.ts`). */
	readonly dynamics: DynamicNames;
}

/** An expression that always raises error `n` (a member that cannot run, an unbound call). */
export const fail =
	(n: number, what?: string): Eval =>
	() => {
		throw new VbaRuntimeError(n, what);
	};
