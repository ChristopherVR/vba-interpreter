import type { Parameter, ProcedureKind } from '../ast/declarations';
import type { ModuleKind, ModuleNode } from '../ast/module';
import { type ParseOptions, parseModule } from '../parse';
import type { Span } from '../span';
import { type AutoExecInfo, AutoExecDetector } from './auto-exec';
import { type MacroHost, MacroListing } from './host-rules';

export type { AutoExecInfo } from './auto-exec';
export type { MacroHost } from './host-rules';

export interface ParameterInfo {
	readonly name: string;
	readonly optional: boolean;
	readonly passing: 'ByVal' | 'ByRef';
	readonly paramArray: boolean;
	readonly isArray: boolean;
	/** The declared type as written, or null (Variant). */
	readonly type: string | null;
	readonly hasDefault: boolean;
}

export interface ProcedureInfo {
	readonly name: string;
	readonly kind: ProcedureKind;
	/** The effective scope: a procedure without one is Public. */
	readonly scope: 'Public' | 'Private' | 'Friend';
	readonly isStatic: boolean;
	readonly span: Span;
	readonly nameSpan: Span;
	readonly parameters: readonly ParameterInfo[];
	readonly returnType: string | null;
	/** Whether the host's Macros dialog lists it (see the README for the rules). */
	readonly isMacro: boolean;
	/**
	 * The name the host's Macros dialog shows (`ThisWorkbook.Foo` for a document module in Excel,
	 * `Foo` otherwise), or null when it is not a macro.
	 */
	readonly macroName: string | null;
	readonly autoExec: AutoExecInfo | null;
}

export interface ListProceduresOptions {
	/** Parse options when `input` is source text. */
	readonly parse?: ParseOptions;
	/** Overrides the module's kind (from the project's `dir` stream). */
	readonly moduleKind?: ModuleKind;
	/** Overrides the module's name (its `VB_Name` attribute otherwise). */
	readonly moduleName?: string;
	/** The host whose Macros dialog rules apply; `generic` by default. */
	readonly host?: MacroHost;
}

function parameterInfo(parameter: Parameter): ParameterInfo {
	return {
		name: parameter.name.name,
		optional: parameter.optional,
		passing: parameter.passing ?? 'ByRef',
		paramArray: parameter.paramArray,
		isArray: parameter.isArray,
		type: parameter.asClause?.type.name ?? null,
		hasDefault: parameter.defaultValue !== null,
	};
}

/**
 * Lists the procedures of a module with what the Macros dialog and the trust UI need: which are
 * macros under the host's rules, the name the dialog shows, and which run without a click.
 */
export function listProcedures(
	input: string | ModuleNode,
	options: ListProceduresOptions = {},
): ProcedureInfo[] {
	const module = typeof input === 'string' ? parseModule(input, options.parse).module : input;
	const moduleKind = options.moduleKind ?? module.moduleKind;
	const moduleName = options.moduleName ?? module.name;
	const host = options.host ?? 'generic';
	const privateModule = module.members.some((member) => member.kind === 'OptionPrivateModule');
	const listing = new MacroListing(host, moduleKind, moduleName, privateModule);
	const autoExec = new AutoExecDetector(module.members, moduleKind, moduleName, host);
	const result: ProcedureInfo[] = [];
	for (const member of module.members) {
		if (member.kind !== 'ProcedureDeclaration') continue;
		const scope = member.scope ?? 'Public';
		const name = member.name.name;
		const macroName = listing.macroName({
			kind: member.procedureKind,
			scope,
			name,
			parameters: member.parameters,
		});
		result.push({
			name,
			kind: member.procedureKind,
			scope,
			isStatic: member.isStatic,
			span: member.span,
			nameSpan: member.name.span,
			parameters: member.parameters.map(parameterInfo),
			returnType: member.returnType?.type.name ?? null,
			isMacro: macroName !== null,
			macroName,
			autoExec: autoExec.detect(member),
		});
	}
	return result;
}
