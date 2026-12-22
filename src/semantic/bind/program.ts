// The binder's entry point: parses every module, declares the project's symbols in two passes and
// binds each module's constant expressions and procedure bodies into one `BoundProgram`.
import {
	forEachChild,
	parseModule,
	type Expression,
	type ModuleKind,
	type ParseOptions,
} from '../../lang/index';
import { ModuleDeclarer } from '../declare';
import { DiagnosticSink } from '../diagnostics';
import { BoundModule } from '../module';
import { BindingTable, BoundProgram, readMayCall } from '../program';
import type { BoundProcedure } from '../procedure';
import { ProcedureScope, ProjectScope, ScopeChain, type HostNames } from '../scope';
import { IdSource, type ConstSymbol } from '../symbols';
import { usesScripting } from '../library/index';
import { TypeIndex, TypeResolver } from '../types-resolve';
import { checkInterfaces, checkPublicMembers } from './checks';
import { BindContext } from './context';
import { checkModuleRules } from './module-rules';
import { ExpressionBinder } from './expressions';
import { collectLocals } from './locals';
import { StatementBinder } from './statements';

/** One module of the project as source text. */
export interface SourceModuleInput {
	/** The module name. */
	readonly name: string;
	/** Standard, class, document or form module. */
	readonly kind: ModuleKind;
	/** The module's source text. */
	readonly source: string;
	/** Opt into plain Basic object assignments and the optional Option VBASupport 0 header. */
	readonly basic?: boolean;
}

/** What `bindProgram` needs to know about the host and the parser. */
export interface BindOptions {
	/** `#Const` values for conditional compilation. */
	readonly constants?: ParseOptions['constants'];
	/** The project's own name, which may qualify its members (`VBAProject.Module1.Foo`). */
	readonly projectName?: string;
	/** Names of the host's global objects (`Application`, `ThisWorkbook`). */
	readonly globals?: Iterable<string>;
	/** Type names available for New in explicitly selected plain Basic modules. */
	readonly dataStructs?: Iterable<string>;
	/** True when the host gives a global object whose members resolve unqualified. */
	readonly globalObject?: boolean;
	/** Names of document modules that have a host object. */
	readonly documentObjects?: Iterable<string>;
	/** Bind Load, Unload and vbFormCode for a project with host-backed UserForms. */
	readonly userForms?: boolean;
	/** Instances of form modules have a host object (undeclared names in a form may be its). */
	readonly formObjects?: boolean;
	/** Whether the host provides the procedure `entry` of a `Declare`d library. */
	readonly declares?: (lib: string, entry: string) => boolean;
	/** Parser limits and the current year for date literals without one. */
	readonly parse?: Pick<ParseOptions, 'limits' | 'currentYear'>;
}

/** Binds a project: every module, every name, call and `With` member. Never throws on bad code. */
export function bindProgram(
	inputs: readonly SourceModuleInput[],
	options: BindOptions = {},
): BoundProgram {
	const sink = new DiagnosticSink();
	const ids = new IdSource();
	const index = new TypeIndex();
	const types = new TypeResolver(index, options.dataStructs);
	types.scripting = inputs.some((input) => usesScripting(input.source));
	const table = new BindingTable();
	const declarer = new ModuleDeclarer(ids, index, types, sink, options.declares);
	const modules = inputs.map((input) => {
		const { module: ast, diagnostics } = parseModule(input.source, {
			...options.parse,
			moduleKind: input.kind,
			basic: input.basic === true,
			...(options.constants ? { constants: options.constants } : {}),
		});
		const m = new BoundModule(input.name, input.kind, ast, input.basic === true);
		for (const d of diagnostics) {
			sink.addParsed(m.name, d);
			if (d.severity === 'error') m.hasErrors = true;
		}
		return m;
	});
	for (const m of modules) declarer.collectTypes(m);
	for (const m of modules) declarer.declareMembers(m);
	// A module that did not parse may have lost where its procedures end.
	for (const m of modules) if (!m.hasErrors) checkModuleRules(m, sink);
	const lower = (names: Iterable<string> | undefined) =>
		new Set([...(names ?? [])].map((n) => n.toLowerCase()));
	const host: HostNames = {
		globals: lower(options.globals),
		globalObject: options.globalObject ?? false,
		documents: lower(options.documentObjects),
		userForms: options.userForms === true,
		formObjects: options.formObjects === true,
		scripting: types.scripting,
		...(options.projectName ? { projectName: options.projectName } : {}),
	};
	const project = new ProjectScope(modules, host);
	const make = (m: BoundModule, p: BoundProcedure | null, scope: ProcedureScope | null) =>
		new BindContext(m, p, new ScopeChain(m, project, scope), scope, table, sink, ids, types);
	const contexts = new Map<BoundProcedure, BindContext>();
	for (const m of modules) {
		bindModuleLevel(new ExpressionBinder(make(m, null, null)), m);
		for (const p of m.procedures) {
			const scope = new ProcedureScope();
			for (const param of p.params) scope.declare(param);
			const ctx = make(m, p, scope);
			contexts.set(p, ctx);
			collectLocals(ctx, p.declaration.body);
			new StatementBinder(new ExpressionBinder(ctx)).block(p.declaration.body);
			summarizeImplicitCalls(ctx, p);
			ctx.reads.length = 0;
		}
		orderConsts(m, table);
		connectHandlers(m, sink);
		checkInterfaces(m, sink);
		checkPublicMembers(m, sink);
	}
	for (const d of sink.items) {
		if (d.severity !== 'error') continue;
		const m = modules.find((x) => x.name === d.module);
		if (m) m.hasErrors = true;
	}
	return new BoundProgram(modules, sink.items, table, contexts);
}

/** Binds the constant expressions at module level: Const values, Enum values, bounds, defaults. */
function bindModuleLevel(binder: ExpressionBinder, m: BoundModule): void {
	for (const c of m.consts) binder.value(c.value);
	for (const e of m.enums)
		for (const member of e.members) if (member.value) binder.value(member.value);
	for (const v of m.variables) {
		for (const b of v.bounds ?? []) {
			if (b.lower) binder.value(b.lower);
			binder.value(b.upper);
		}
		const fixed = v.declaration?.asClause?.fixedLength;
		if (fixed) binder.value(fixed);
	}
	for (const u of m.udts) {
		for (const f of u.fields) {
			for (const b of f.bounds ?? []) {
				if (b.lower) binder.value(b.lower);
				binder.value(b.upper);
			}
			const type = f.type.kind === 'array' ? f.type.element : f.type;
			if (type.kind === 'scalar' && type.fixedLength) binder.value(type.fixedLength);
		}
	}
	for (const p of m.procedures)
		for (const param of p.params) if (param.defaultValue) binder.value(param.defaultValue);
}

/** Sorts the module's constants so each follows the constants of its own module it uses. */
function orderConsts(m: BoundModule, table: BindingTable): void {
	const done = new Set<ConstSymbol>();
	const sorted: ConstSymbol[] = [];
	const visiting = new Set<ConstSymbol>();
	const uses = (e: Expression, out: ConstSymbol[]): void => {
		const b = table.bindings.get(e);
		if (b?.kind === 'const' && b.symbol.module === m.name && b.symbol.procedure === null)
			out.push(b.symbol);
		forEachChild(e, (child) => uses(child as Expression, out));
	};
	const visit = (c: ConstSymbol): void => {
		if (done.has(c) || visiting.has(c)) return;
		visiting.add(c);
		const deps: ConstSymbol[] = [];
		uses(c.value, deps);
		for (const d of deps) visit(d);
		visiting.delete(c);
		done.add(c);
		sorted.push(c);
	};
	for (const c of m.consts) visit(c);
	m.consts.splice(0, m.consts.length, ...sorted);
}

/** Finds the `<variable>_<event>` handlers of the module's `WithEvents` variables. */
function connectHandlers(m: BoundModule, sink: DiagnosticSink): void {
	for (const v of m.variables) {
		if (!v.withEvents) continue;
		if (m.kind === 'standard') {
			// WithEvents needs an object to receive the events: a class or document module.
			const span = v.declaration?.span;
			if (span) sink.add(m.name, 'only-valid-in-object-module', span);
			continue;
		}
		const prefix = `${v.name.toLowerCase()}_`;
		const events = new Map<string, BoundProcedure>();
		for (const [key, group] of m.groups)
			if (key.startsWith(prefix) && group.method?.kind === 'Sub')
				events.set(key.slice(prefix.length), group.method);
		m.eventHandlers.set(v.name.toLowerCase(), events);
	}
}

/**
 * `ProcedureFacts.implicitCalls`: the procedure reads a value that may run code implicitly, and the
 * default member of each class-typed operand it reads that way joins its callees.
 */
function summarizeImplicitCalls(ctx: BindContext, p: BoundProcedure): void {
	for (const e of ctx.reads) {
		if (!readMayCall(ctx.table, e)) continue;
		p.facts.implicitCalls = true;
		const t = ctx.table.types.get(e);
		if (t?.kind !== 'object' || !t.classModule) continue;
		const d = ctx.scope.project.module(t.classModule)?.defaultMember;
		const proc = d ? (d.reader ?? d.method ?? d.any) : null;
		if (proc) p.facts.callees.add(proc);
	}
}
