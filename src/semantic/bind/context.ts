// The state the binder carries through one module or procedure: where it is, what it has found
// so far and where to record results. Expression and statement binders share one context.
import type { Expression, NameRef, Span, Statement } from '../../lang/index';
import type { Binding, Invocation, WithBlock } from '../bindings';
import type { DiagnosticSink, SemanticDiagnosticCode } from '../diagnostics';
import type { BoundModule } from '../module';
import type { BindingTable } from '../program';
import type { BoundProcedure } from '../procedure';
import type { ProcedureScope, ScopeChain } from '../scope';
import { UsageFacts, type IdSource, type VariableSymbol } from '../symbols';
import type { TypeResolver } from '../types-resolve';
import type { StaticType } from '../types';

export class BindContext {
	/** The open `With` blocks, innermost last. */
	readonly withStack: WithBlock[] = [];
	/** Every expression bound for its value in this procedure (for the implicit-call summary). */
	readonly reads: Expression[] = [];
	/** The loops around the statement being bound (Exit For and Exit Do need theirs). */
	readonly loopStack: ('For' | 'Do')[] = [];
	/** The control variables (symbol ids) of the open For and For Each loops, innermost last. */
	readonly loopVariables: { readonly kind: 'For' | 'ForEach'; readonly symbol: number | null }[] =
		[];
	/** Lower-case names already resolved from an outer scope inside this procedure. */
	readonly outerNames = new Set<string>();

	constructor(
		readonly module: BoundModule,
		readonly procedure: BoundProcedure | null,
		readonly scope: ScopeChain,
		readonly procedureScope: ProcedureScope | null,
		readonly table: BindingTable,
		readonly diagnostics: DiagnosticSink,
		readonly ids: IdSource,
		readonly types: TypeResolver,
		/** A debugger's watch: names must be declared, and the project's state does not change. */
		readonly watching = false,
	) {}

	bind(node: Expression, binding: Binding): Binding {
		this.table.bindings.set(node, binding);
		return binding;
	}

	invoke(node: Expression | Statement, invocation: Invocation): void {
		this.table.invocations.set(node, invocation);
	}

	type(node: Expression, type: StaticType): StaticType {
		this.table.types.set(node, type);
		return type;
	}

	report(code: SemanticDiagnosticCode, span: Span, detail?: string): void {
		if (!this.watching) this.module.hasErrors ||= code !== 'declare-not-supported';
		this.diagnostics.add(this.module.name, code, span, detail);
	}

	/** Marks that the procedure touches something that may answer asynchronously. */
	dynamic(): void {
		if (this.procedure) this.procedure.facts.dynamic = true;
	}

	/** The names that loops of the procedure count with, in lower case: only variables can be. */
	readonly variableNames = new Set<string>();

	/** The names the procedure assigns to without arguments, in lower case. */
	readonly assignedNames = new Set<string>();

	/** Implicit locals that back undeclared names resolved at run time, by lower-case name. */
	private readonly fallbacks = new Map<string, VariableSymbol>();

	/**
	 * The implicit local behind an undeclared name that may be a host member at run time. It is not
	 * entered in the procedure scope, so every reference stays dynamic.
	 */
	fallbackLocal(name: NameRef): VariableSymbol | null {
		const key = name.name.toLowerCase();
		const known = this.fallbacks.get(key);
		if (known) return known;
		const symbol = this.implicitLocal(name, false);
		if (symbol) this.fallbacks.set(key, symbol);
		return symbol;
	}

	/** Declares an implicit local for an undeclared name (no `Option Explicit`). */
	implicitLocal(name: NameRef, enterScope = true): VariableSymbol | null {
		const p = this.procedure;
		if (!p || !this.procedureScope || this.watching) return null;
		const symbol: VariableSymbol = {
			kind: 'variable',
			id: this.ids.take(),
			name: name.name,
			scope: p.declaration.isStatic ? 'static' : 'local',
			module: this.module.name,
			isPublic: false,
			type: this.types.declared(name, null, null, this.module),
			bounds: null,
			isNew: false,
			withEvents: false,
			implicit: true,
			slot: p.declaration.isStatic ? p.statics.length : p.params.length + 1 + p.locals.length,
			declaration: null,
			usage: new UsageFacts(),
		};
		(p.declaration.isStatic ? p.statics : p.locals).push(symbol);
		if (enterScope) this.procedureScope.declare(symbol);
		return symbol;
	}
}
