// Name lookup ([MS-VBAL] 5.6.10): procedure scope, then the module, then the project (module
// names, classes, Public members of standard modules, Public enums), then VBA's library, then the
// host's named globals. What none of them declares is left to the caller (dynamic or implicit).
import type { Binding } from './bindings';
import { basicEntries } from './library/basic';
import { SCRIPTING, SCRIPTING_CONSTANTS, libraryEntry } from './library/index';
import type { BoundModule, ModuleMemberSymbol } from './module';
import { PropertyGroup } from './procedure';
import type { ConstSymbol, ParamSymbol, VariableSymbol } from './symbols';

/** Converts a module-level symbol to the binding a reference to it gets. */
export function memberBinding(
	symbol: ModuleMemberSymbol,
	receiver: 'none' | 'self' | 'object',
): Binding {
	if (symbol instanceof PropertyGroup) return { kind: 'procedure', group: symbol, receiver };
	switch (symbol.kind) {
		case 'variable':
			return { kind: 'variable', symbol };
		case 'const':
			return { kind: 'const', symbol };
		case 'enum':
			return { kind: 'enum', symbol };
		case 'enumMember':
			return { kind: 'enumMember', symbol };
		case 'declare':
			return { kind: 'declare', symbol };
	}
}

/** Whether a module-level symbol is visible outside its module (Public). */
export function isPublicSymbol(symbol: ModuleMemberSymbol): boolean {
	return symbol instanceof PropertyGroup ? symbol.isPublic : symbol.isPublic;
}

/** Whether module `from` may see `symbol` of module `owner` through a qualifier. */
export const isVisible = (
	symbol: ModuleMemberSymbol,
	owner: BoundModule,
	from: BoundModule,
): boolean => owner === from || isPublicSymbol(symbol);

const isEnumSymbol = (symbol: ModuleMemberSymbol): boolean =>
	!(symbol instanceof PropertyGroup) && (symbol.kind === 'enum' || symbol.kind === 'enumMember');

export interface HostNames {
	/** Names of `options.globals`. */
	readonly globals: ReadonlySet<string>;
	/** True when `options.globalObject` is given: undeclared names may be its members. */
	readonly globalObject: boolean;
	/** Document modules that have a host object. */
	readonly documents: ReadonlySet<string>;
	readonly userForms?: boolean;
	/** Instances of form modules have a host object, whose members a form's code may name. */
	readonly formObjects?: boolean;
	/** The project uses the Scripting library early bound: its constants and qualifier resolve. */
	readonly scripting?: boolean;
	/** The project's own name, a qualifier of its members. */
	readonly projectName?: string;
}

/** The project: module names, classes and the Public members of standard modules. */
export class ProjectScope {
	private readonly modules = new Map<string, BoundModule>();
	private readonly publics = new Map<
		string,
		{ module: BoundModule; symbol: ModuleMemberSymbol }[]
	>();

	constructor(
		modules: readonly BoundModule[],
		readonly host: HostNames,
	) {
		for (const m of modules) {
			this.modules.set(m.name.toLowerCase(), m);
			for (const [key, symbol] of m.members) {
				// Standard modules export their Public members; every module exports Public Enums.
				if (!isPublicSymbol(symbol) || (m.kind !== 'standard' && !isEnumSymbol(symbol))) continue;
				const list = this.publics.get(key);
				if (list) list.push({ module: m, symbol });
				else this.publics.set(key, [{ module: m, symbol }]);
			}
		}
	}

	module(name: string): BoundModule | undefined {
		return this.modules.get(name.toLowerCase());
	}

	private implemented: Set<BoundModule> | undefined;

	/**
	 * True when some class `Implements` this one: an object declared as it may then be another
	 * class seen through it, so its members cannot be bound early.
	 */
	isImplemented(m: BoundModule): boolean {
		if (!this.implemented) {
			this.implemented = new Set();
			for (const each of this.modules.values())
				for (const i of each.implements) this.implemented.add(i);
		}
		return this.implemented.has(m);
	}

	/**
	 * A project-level name: a standard or document module, else a Public member of another module,
	 * else a class. `'ambiguous'` when two modules export it.
	 */
	lookup(name: string, from: BoundModule): Binding | 'ambiguous' | undefined {
		const key = name.toLowerCase();
		const named = this.moduleName(key);
		if (named && named.kind !== 'class') return named;
		// A class gives its name up to a Public variable or procedure; `As Item` still finds it.
		return this.exported(this.publics.get(key)?.filter((e) => e.module !== from)) ?? named;
	}

	/** What `Project.name` refers to: a module, or a Public member of any standard module. */
	qualified(name: string): Binding | 'ambiguous' | undefined {
		const key = name.toLowerCase();
		return this.moduleName(key) ?? this.exported(this.publics.get(key));
	}

	private moduleName(key: string): Binding | undefined {
		const m = this.modules.get(key);
		if (m) {
			if (m.kind === 'class' || m.kind === 'form') return { kind: 'class', module: m };
			if (m.kind === 'document' && this.host.documents.has(key))
				return { kind: 'documentObject', module: m };
			return { kind: 'module', module: m };
		}
		return undefined;
	}

	private exported(
		found: { module: BoundModule; symbol: ModuleMemberSymbol }[] | undefined,
	): Binding | 'ambiguous' | undefined {
		if (!found || found.length === 0) return undefined;
		if (found.length > 1) return 'ambiguous';
		const only = found[0] as { module: BoundModule; symbol: ModuleMemberSymbol };
		return memberBinding(only.symbol, 'none');
	}
}

/** The names a procedure declares: parameters, locals, Static locals and local constants. */
export class ProcedureScope {
	private readonly names = new Map<string, VariableSymbol | ParamSymbol | ConstSymbol>();

	declare(symbol: VariableSymbol | ParamSymbol | ConstSymbol): boolean {
		const key = symbol.name.toLowerCase();
		if (this.names.has(key)) return false;
		this.names.set(key, symbol);
		return true;
	}

	lookup(name: string): Binding | undefined {
		const s = this.names.get(name.toLowerCase());
		if (!s) return undefined;
		if (s.kind === 'param') return { kind: 'param', symbol: s };
		if (s.kind === 'const') return { kind: 'const', symbol: s };
		return s.implicit ? { kind: 'implicit', symbol: s } : { kind: 'variable', symbol: s };
	}
}

/**
 * The full lookup chain for one module (and, inside a procedure, its procedure scope). Returns
 * undefined for a name nothing declares.
 */
export class ScopeChain {
	constructor(
		readonly module: BoundModule,
		readonly project: ProjectScope,
		readonly procedure: ProcedureScope | null,
	) {}

	lookup(name: string): Binding | 'ambiguous' | undefined {
		const local = this.procedure?.lookup(name);
		if (local) return local;
		const own = this.module.members.get(name.toLowerCase());
		if (own) return memberBinding(own, this.module.perInstance ? 'self' : 'none');
		const project = this.project.lookup(name, this.module);
		if (project) return project;
		const basic = this.module.basic ? basicEntries.get(name.toLowerCase()) : undefined;
		const entry = basic ?? libraryEntry(name);
		if (entry) {
			if (entry.kind === 'function') return { kind: 'libraryFunction', entry };
			if (entry.kind === 'constant') return { kind: 'libraryConstant', entry };
			return { kind: 'libraryObject', entry };
		}
		if (this.project.host.globals.has(name.toLowerCase())) return { kind: 'hostGlobal', name };
		if (this.project.host.scripting) {
			if (name.toLowerCase() === 'scripting') return { kind: 'libraryObject', entry: SCRIPTING };
			const constant = SCRIPTING_CONSTANTS.get(name.toLowerCase());
			if (constant) return { kind: 'libraryConstant', entry: constant };
		}
		return undefined;
	}

	/** True when an undeclared name may still be a member of a host object at run time. */
	get hasDynamicScope(): boolean {
		return (
			this.project.host.globalObject ||
			(this.module.kind === 'form' && this.project.host.formObjects === true) ||
			(this.module.kind === 'document' &&
				this.project.host.documents.has(this.module.name.toLowerCase()))
		);
	}
}
