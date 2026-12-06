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
	hasGoTo = false;
	hasGoSub = false;
	hasOnGoTo = false;
	hasOnError = false;
	hasResume = false;
	hasLineNumbers = false;
	/** Contains `End` or `Stop`. */
	hasEnd = false;
	/** Calls a procedure of the project. */
	readonly callees = new Set<BoundProcedure>();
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

export class BoundProcedure {
	/** Parameters in order; parameter i is frame slot i. */
	readonly params: ParamSymbol[] = [];
	/** The return value of a Function or Property Get (frame slot `params.length`), else null. */
	result: VariableSymbol | null = null;
	/** `Dim` and implicit locals: frame slots from `params.length + 1`. */
	readonly locals: VariableSymbol[] = [];
	/** `Static` locals (and every local of a `Static Sub`): slots of the procedure's static store. */
	readonly statics: VariableSymbol[] = [];
	readonly consts: ConstSymbol[] = [];
	/** Label or line number (lower case) -> the `Label` statement that defines it. */
	readonly labels = new Map<string, LabelStatement>();
	/** `With` blocks by id (the index here). */
	readonly withBlocks: WithBlock[] = [];
	readonly facts = new ProcedureFacts();

	constructor(
		readonly id: number,
		readonly module: BoundModule,
		readonly declaration: ProcedureDeclaration,
		/** The declared return type of a Function or Property Get; null for Sub/Let/Set. */
		readonly returnType: StaticType | null,
	) {}

	get name(): string {
		return this.declaration.name.name;
	}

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
	method: BoundProcedure | null = null;
	get: BoundProcedure | null = null;
	let: BoundProcedure | null = null;
	set: BoundProcedure | null = null;

	constructor(
		readonly name: string,
		readonly module: BoundModule,
	) {}

	/** The procedure a read or call uses: the method, else Property Get. */
	get reader(): BoundProcedure | null {
		return this.method ?? this.get;
	}

	/** Any member of the group, for its scope and parameters. */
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

	get isPublic(): boolean {
		return [this.method, this.get, this.let, this.set].some((p) => p !== null && p.isPublic);
	}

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
