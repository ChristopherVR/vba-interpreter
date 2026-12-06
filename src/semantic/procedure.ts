// A bound procedure: its parameters, frame layout, labels, With blocks and the facts executors use
// to choose a fast path (does it jump, trap errors, call host objects?).
import type { LabelStatement, ProcedureDeclaration, ProcedureKind } from '../lang/index';
import type { WithBlock } from './bindings';
import type { LibraryFunction } from './library/index';
import type { BoundModule } from './module';
import type { ConstSymbol, ParamSymbol, VariableSymbol } from './symbols';
import type { StaticType } from './types';

/** What a procedure body contains, for executors that pick a simpler path when they can. */
export class ProcedureFacts {
	/** Contains `GoTo`. */
	hasGoTo = false;
	/** Contains `GoSub`, or `On ... GoSub`. */
	hasGoSub = false;
	/** Contains `On ... GoTo` or `On ... GoSub`. */
	hasOnGoTo = false;
	/** Contains an `On Error` statement. */
	hasOnError = false;
	/** Contains a `Resume` statement. */
	hasResume = false;
	/** Has a line-number label (`10 x = 1`), which `Erl` reports. */
	hasLineNumbers = false;
	/** Contains `End` or `Stop`. */
	hasEnd = false;
	/** Calls a procedure of the project. */
	readonly callees = new Set<BoundProcedure>();
	/** The library functions it calls. */
	readonly library = new Set<LibraryFunction>();
	/**
	 * Touches something that may answer asynchronously: a host object, a run-time member, an
	 * asynchronous library function or an event. A procedure whose transitive callees are all free
	 * of it can run synchronously.
	 */
	dynamic = false;
	/**
	 * Writes storage another activation can see: a module or class field, a ByRef parameter, an
	 * object's member, or a host name. Callees are not included (see `callees`). With
	 * `usage.written` of a parameter, this tells whether a ByRef argument can be read-only.
	 */
	writesShared = false;
	/** Raises an event (`RaiseEvent`). */
	raisesEvents = false;
	/**
	 * Evaluates an expression that may run code implicitly (`BoundProgram.mayCallDefault`): an
	 * object's default member or enumerator. The default member of a class-typed operand is also
	 * in `callees`.
	 */
	implicitCalls = false;
}

/**
 * One procedure of a bound module (each Property accessor is its own procedure), with its
 * symbols, frame layout, labels and `With` blocks.
 */
export class BoundProcedure {
	/** Parameters in order; parameter i is frame slot i. */
	readonly params: ParamSymbol[] = [];
	/** The return value of a Function or Property Get (frame slot `params.length`), else null. */
	result: VariableSymbol | null = null;
	/** `Dim` and implicit locals: frame slots from `params.length + 1`. */
	readonly locals: VariableSymbol[] = [];
	/** `Static` locals (and every local of a `Static Sub`): slots of the procedure's static store. */
	readonly statics: VariableSymbol[] = [];
	/** Constants declared inside the procedure. */
	readonly consts: ConstSymbol[] = [];
	/** The `Label` statement that defines each label or line number (lower case). */
	readonly labels = new Map<string, LabelStatement>();
	/** `With` blocks by id (the index here). */
	readonly withBlocks: WithBlock[] = [];
	/** What the body contains. */
	readonly facts = new ProcedureFacts();

	constructor(
		/** A number unique among the program's symbols and procedures. */
		readonly id: number,
		/** The module that declares it. */
		readonly module: BoundModule,
		/** The procedure's AST node. */
		readonly declaration: ProcedureDeclaration,
		/** The declared return type of a Function or Property Get; null for Sub/Let/Set. */
		readonly returnType: StaticType | null,
	) {}

	/** The procedure name, as declared. */
	get name(): string {
		return this.declaration.name.name;
	}

	/** `Sub`, `Function`, `PropertyGet`, `PropertyLet` or `PropertySet`. */
	get kind(): ProcedureKind {
		return this.declaration.procedureKind;
	}

	/** Callable from other modules by early binding: Public or Friend. */
	get isPublic(): boolean {
		return this.declaration.scope !== 'Private';
	}

	/**
	 * Who may call it: `public` everyone, `friend` early-bound callers in the project only (late
	 * binding through `As Object` raises 438), `private` its own module.
	 */
	get visibility(): 'public' | 'friend' | 'private' {
		const scope = this.declaration.scope;
		return scope === 'Private' ? 'private' : scope === 'Friend' ? 'friend' : 'public';
	}

	/** `Module1.Foo`. */
	get qualifiedName(): string {
		return `${this.module.name}.${this.name}`;
	}

	/** Frame slots: parameters, the result slot, then locals. */
	get frameSize(): number {
		return this.params.length + 1 + this.locals.length;
	}
}

/**
 * Everything one name of a module stands for: a Sub or Function (`method`), or the Property
 * Get/Let/Set procedures that share a name. Calls bind to the group; the executor picks the
 * accessor from the context (read, Let assignment, Set assignment).
 */
export class PropertyGroup {
	/** The Sub or Function of this name, if the name is one. */
	method: BoundProcedure | null = null;
	/** The `Property Get` of this name. */
	get: BoundProcedure | null = null;
	/** The `Property Let` of this name. */
	let: BoundProcedure | null = null;
	/** The `Property Set` of this name. */
	set: BoundProcedure | null = null;

	constructor(
		/** The name, as first declared. */
		readonly name: string,
		/** The module that declares the group. */
		readonly module: BoundModule,
	) {}

	/** The procedure a read or call uses: the method, else Property Get. */
	get reader(): BoundProcedure | null {
		return this.method ?? this.get;
	}

	/** The procedure an access runs: Function or Get to read, Sub (else Get) to call, Let, Set. */
	forAccess(access: 'get' | 'call' | 'let' | 'set'): BoundProcedure | null {
		switch (access) {
			case 'get':
				return this.reader;
			case 'call':
				return this.method ?? this.get;
			case 'let':
				return this.let;
			case 'set':
				return this.set;
		}
	}

	get any(): BoundProcedure {
		const p = this.method ?? this.get ?? this.let ?? this.set;
		if (!p) throw new Error(`empty procedure group ${this.name}`);
		return p;
	}

	/** True when any member of the group is public. */
	get isPublic(): boolean {
		return [this.method, this.get, this.let, this.set].some((p) => p !== null && p.isPublic);
	}

	/**
	 * Puts a procedure in its slot. Returns false, and changes nothing, when the slot is taken or
	 * the procedure would mix a Sub or Function with Property procedures (a duplicate declaration).
	 */
	add(procedure: BoundProcedure): boolean {
		const slot =
			procedure.kind === 'PropertyGet'
				? 'get'
				: procedure.kind === 'PropertyLet'
					? 'let'
					: procedure.kind === 'PropertySet'
						? 'set'
						: 'method';
		if (this[slot] !== null) return false;
		if (slot === 'method' && (this.get || this.let || this.set)) return false;
		if (slot !== 'method' && this.method) return false;
		this[slot] = procedure;
		return true;
	}
}
