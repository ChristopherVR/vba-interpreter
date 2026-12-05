import type {
	ModuleMember,
	Parameter,
	ProcedureDeclaration,
	ProcedureKind,
} from './ast/declarations';
import type { ModuleKind, ModuleNode } from './ast/module';
import { type ParseOptions, parseModule } from './parse';
import type { Span } from './span';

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

/** Why a procedure runs without the user starting it. */
export interface AutoExecInfo {
	/**
	 * `auto-macro`: a name the host runs on open, close, new or exit (`Auto_Open`, `AutoOpen`, a
	 * `Main` in an `AutoExec` module). `document-event`: an event handler of a document module
	 * (`Workbook_Open`, `Worksheet_Change`, `Document_Open`). `withevents-handler`: a handler of a
	 * `WithEvents` variable (`App_WorkbookOpen`), which runs once the variable is connected.
	 */
	readonly kind: 'auto-macro' | 'document-event' | 'withevents-handler';
	/** The object (`Workbook`, `Document`, `App`, or the module name) and its event. */
	readonly object: string;
	readonly event: string;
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
	/** Whether the host's Macros dialog lists it (a public Sub without parameters, see the README). */
	readonly isMacro: boolean;
	readonly autoExec: AutoExecInfo | null;
}

export type MacroHost = 'excel' | 'word' | 'powerpoint' | 'visio' | 'generic';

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

const AUTO_MACROS = new Map(
	[
		'Auto_Open',
		'Auto_Close',
		'Auto_Activate',
		'Auto_Deactivate',
		'AutoOpen',
		'AutoClose',
		'AutoExec',
		'AutoNew',
		'AutoExit',
	].map((name) => [name.toLowerCase(), name]),
);
const AUTO_MODULES = new Map(
	['AutoExec', 'AutoOpen', 'AutoNew', 'AutoClose', 'AutoExit'].map((name) => [
		name.toLowerCase(),
		name,
	]),
);
const DOCUMENT_EVENT = /^(Workbook|Worksheet|Chart|Document|Presentation)_([A-Za-z]\w*)$/i;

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

function withEventsNames(members: readonly ModuleMember[]): Map<string, string> {
	const names = new Map<string, string>();
	for (const member of members) {
		if (member.kind !== 'VariableDeclaration') continue;
		for (const declarator of member.declarators)
			if (declarator.withEvents)
				names.set(declarator.name.name.toLowerCase(), declarator.name.name);
	}
	return names;
}

function autoExecOf(
	procedure: ProcedureDeclaration,
	moduleKind: ModuleKind,
	moduleName: string | null,
	handlers: ReadonlyMap<string, string>,
): AutoExecInfo | null {
	const name = procedure.name.name;
	const lower = name.toLowerCase();
	if (procedure.procedureKind === 'Sub' || procedure.procedureKind === 'Function') {
		const auto = AUTO_MACROS.get(lower);
		if (
			auto &&
			(moduleKind === 'standard' || moduleKind === 'document') &&
			procedure.procedureKind === 'Sub'
		)
			return { kind: 'auto-macro', object: moduleName ?? '', event: auto };
		const autoModule = moduleName ? AUTO_MODULES.get(moduleName.toLowerCase()) : undefined;
		if (
			autoModule &&
			lower === 'main' &&
			moduleKind === 'standard' &&
			procedure.procedureKind === 'Sub'
		)
			return { kind: 'auto-macro', object: autoModule, event: 'Main' };
	}
	if (procedure.procedureKind !== 'Sub') return null;
	const underscore = name.indexOf('_');
	if (
		underscore > 0 &&
		(moduleKind === 'class' || moduleKind === 'document' || moduleKind === 'form')
	) {
		const variable = handlers.get(name.slice(0, underscore).toLowerCase());
		if (variable)
			return { kind: 'withevents-handler', object: variable, event: name.slice(underscore + 1) };
	}
	const event = DOCUMENT_EVENT.exec(name);
	if (event && moduleKind === 'document') {
		const object = event[1] ?? '';
		return {
			kind: 'document-event',
			object: object.charAt(0).toUpperCase() + object.slice(1).toLowerCase(),
			event: event[2] ?? '',
		};
	}
	return null;
}

/**
 * Lists the procedures of a module with what the Macros dialog and the trust UI need. A macro is
 * a Sub that is not Private and takes no parameters, in a standard module without `Option
 * Private Module`, or in a document module (`ThisWorkbook`, `Sheet1`, `ThisDocument`) except in
 * PowerPoint, which has none. Class and form modules have no macros.
 */
export function listProcedures(
	input: string | ModuleNode,
	options: ListProceduresOptions = {},
): ProcedureInfo[] {
	const module = typeof input === 'string' ? parseModule(input, options.parse).module : input;
	const moduleKind = options.moduleKind ?? module.moduleKind;
	const moduleName = options.moduleName ?? module.name;
	const privateModule = module.members.some((member) => member.kind === 'OptionPrivateModule');
	const host = options.host ?? 'generic';
	const handlers = withEventsNames(module.members);
	const macroModule =
		(moduleKind === 'standard' && !privateModule) ||
		(moduleKind === 'document' && host !== 'powerpoint');
	const result: ProcedureInfo[] = [];
	for (const member of module.members) {
		if (member.kind !== 'ProcedureDeclaration') continue;
		const scope = member.scope ?? 'Public';
		result.push({
			name: member.name.name,
			kind: member.procedureKind,
			scope,
			isStatic: member.isStatic,
			span: member.span,
			nameSpan: member.name.span,
			parameters: member.parameters.map(parameterInfo),
			returnType: member.returnType?.type.name ?? null,
			isMacro:
				macroModule &&
				member.procedureKind === 'Sub' &&
				scope !== 'Private' &&
				member.parameters.length === 0,
			autoExec: autoExecOf(member, moduleKind, moduleName, handlers),
		});
	}
	return result;
}
