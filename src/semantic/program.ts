// The bound program: the modules with their symbols, and side tables keyed by AST node that say
// what each name, call and `.member` refers to. It is the one model both executors read: the
// interpreter walks it, the compiler emits JavaScript from it.
import type { Expression, ReDimClause, Statement } from '../lang/index';
import type { Binding, Invocation, WithBlock } from './bindings';
import type { BindContext } from './bind/context';
import type { BoundDiagnostic } from './diagnostics';
import type { BoundModule } from './module';
import type { BoundProcedure, PropertyGroup } from './procedure';
import { comparisonTyping, isTypedOperand } from './operands';
import { VARIANT, type StaticType } from './types';

/** The side tables the binder fills; one per program. */
export class BindingTable {
	/** What each name, `Me`, member access, `!` access or call refers to. */
	readonly bindings = new Map<Expression, Binding>();
	/** What each call, index or call statement does. */
	readonly invocations = new Map<Expression | Statement, Invocation>();
	/** The `With` block of each `.member` or `!key` written without an object. */
	readonly withRefs = new Map<Expression, WithBlock>();
	/** The element type each ReDim clause names with `As`. */
	readonly redims = new Map<ReDimClause, StaticType>();
	/** The static type of each expression the binder could type. */
	readonly types = new Map<Expression, StaticType>();
	/** Values used as objects (Set, Is, a Variant or Object argument): no default member is read. */
	readonly objectUses = new Set<Expression>();
}

/**
 * `BoundProgram.mayCallDefault` over the side tables: a Variant or Object value read for its value,
 * unless it is passed on as an object, is an operator's result, or is the result of a library
 * function that never returns an object (`Len(s)`, `Mid(s, 2)`).
 */
export function readMayCall(table: BindingTable, e: Expression): boolean {
	// An operator's result is never an object (its operands are reads of their own).
	if (e.kind === 'Binary' || e.kind === 'Unary' || e.kind === 'TypeOf') return false;
	if (table.objectUses.has(e)) return false;
	const t = table.types.get(e);
	if (t !== undefined && t.kind !== 'variant' && t.kind !== 'object') return false;
	const inv = table.invocations.get(e);
	return !(inv?.kind === 'library' && !inv.entry.mayReturnObject);
}

/**
 * A bound project: what `bindProgram` returns. It holds the bound modules and the compile
 * diagnostics, and answers, for any AST node of the project, what the binder decided about it.
 */
export class BoundProgram {
	private readonly byName = new Map<string, BoundModule>();

	constructor(
		/** The modules, in the order they were given to `bindProgram`. */
		readonly modules: readonly BoundModule[],
		/** Parse and compile diagnostics of every module. */
		readonly diagnostics: readonly BoundDiagnostic[],
		private readonly table: BindingTable,
		private readonly contexts: ReadonlyMap<BoundProcedure, BindContext> = new Map(),
	) {
		for (const m of modules) this.byName.set(m.name.toLowerCase(), m);
	}

	/** The scope a procedure was bound in, for a debugger's watches (bind/watch.ts). */
	contextOf(p: BoundProcedure): BindContext | undefined {
		return this.contexts.get(p);
	}

	/** The module with this name, compared case-insensitively. */
	module(name: string): BoundModule | undefined {
		return this.byName.get(name.toLowerCase());
	}

	/**
	 * Whether evaluating `e` for its value may run code implicitly: read an object's default member
	 * (a Variant, Object or class-typed operand of an operator, a Let, Print, a conversion, an
	 * index), or enumerate it (`For Each`). False for literals, typed scalars, and values passed on
	 * as objects (Set, Is, TypeOf, a Variant or Object argument). Conservative: true may still not
	 * call anything.
	 */
	mayCallDefault(e: Expression): boolean {
		return readMayCall(this.table, e);
	}

	/** What a `Name`, `Me`, `MemberAccess`, `DictionaryAccess` or `CallOrIndex` refers to. */
	binding(node: Expression): Binding | undefined {
		return this.table.bindings.get(node);
	}

	/** What a `CallOrIndex` or call statement does. */
	invocation(node: Expression | Statement): Invocation | undefined {
		return this.table.invocations.get(node);
	}

	/** The `With` block a `.member` or `!key` with no object refers to. */
	withBlock(node: Expression): WithBlock | undefined {
		return this.table.withRefs.get(node);
	}

	/** The element type the `As` clause of a ReDim gives, or undefined without one. */
	redimType(clause: ReDimClause): StaticType | undefined {
		return this.table.redims.get(clause);
	}

	/** The static type of an expression (Variant when nothing is known). */
	typeOf(node: Expression): StaticType {
		return this.table.types.get(node) ?? VARIANT;
	}

	/** Whether a comparison operand counts as declared (typed); see `isTypedOperand`. */
	isTypedOperand(node: Expression): boolean {
		return isTypedOperand(this, node);
	}

	/** How two operands compare when one holds a number and the other text; see `comparisonTyping`. */
	comparisonTyping(left: Expression, right: Expression): boolean | 'string' | 'literal' {
		return comparisonTyping(this, left, right);
	}

	/**
	 * Finds a procedure group by `Module.Name` or by an unambiguous `Name` among the standard
	 * modules (as `Application.Run` does). Private procedures are found when qualified.
	 */
	findGroup(name: string): PropertyGroup | 'ambiguous' | undefined {
		const dot = name.lastIndexOf('.');
		if (dot > 0) {
			const m = this.module(name.slice(0, dot));
			return m?.groups.get(name.slice(dot + 1).toLowerCase());
		}
		const found: PropertyGroup[] = [];
		for (const m of this.modules) {
			const g = m.groups.get(name.toLowerCase());
			if (g && (m.kind === 'standard' || m.kind === 'document')) found.push(g);
		}
		if (found.length > 1) {
			const standard = found.filter((g) => g.module.kind === 'standard');
			return standard.length === 1 ? standard[0] : 'ambiguous';
		}
		return found[0];
	}

	/** Every bound procedure of every module. */
	*procedures(): IterableIterator<BoundProcedure> {
		for (const m of this.modules) yield* m.procedures;
	}

	/** True when any module has a compile error. */
	get hasErrors(): boolean {
		return this.modules.some((m) => m.hasErrors);
	}
}
