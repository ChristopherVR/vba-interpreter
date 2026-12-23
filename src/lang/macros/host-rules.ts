// How each host's Macros dialog lists the procedures of a module, as observed in Excel, Word,
// PowerPoint and Visio (`__fixtures__/office-macros.json`).
// In Visio (Microsoft 365, 16.0), standard modules, `ThisDocument`, `Optional` parameters,
// `Static Sub` and `Friend` are listed, while `Option Private Module`, `ParamArray`, `Private`,
// functions, properties, class modules and form modules are omitted. Visio qualifies
// `ThisDocument` macros as `ThisDocument.<Name>` and standard-module macros as
// `<Document>.<Module>.<Name>` (`<Module>.<Name>` here since `listProcedures` inspects one module).
import type { ModuleKind } from '../ast/module';
import type { Parameter } from '../ast/declarations';

/**
 * The Office application whose Macros dialog rules apply. `generic` lists document-module Subs
 * by their bare name, as Word does.
 */
export type MacroHost = 'excel' | 'word' | 'powerpoint' | 'visio' | 'generic';

interface HostRules {
	/** Whether Subs of document modules (`ThisWorkbook`, `Sheet1`, `ThisDocument`) are listed. */
	readonly documentMacros: boolean;
	/** Whether a document module's macros are shown as `Module.Name` (Excel, Visio). */
	readonly qualifyDocumentMacros: boolean;
	/** Whether a standard module's macros are qualified with `Module.Name` (Visio). */
	readonly qualifyStandardMacros: boolean;
}

const RULES: Readonly<Record<MacroHost, HostRules>> = {
	excel: { documentMacros: true, qualifyDocumentMacros: true, qualifyStandardMacros: false },
	word: { documentMacros: true, qualifyDocumentMacros: false, qualifyStandardMacros: false },
	// PowerPoint projects have no document modules.
	powerpoint: { documentMacros: false, qualifyDocumentMacros: false, qualifyStandardMacros: false },
	visio: { documentMacros: true, qualifyDocumentMacros: true, qualifyStandardMacros: true },
	generic: { documentMacros: true, qualifyDocumentMacros: false, qualifyStandardMacros: false },
};

/** What decides whether, and how, a host lists one procedure as a macro. */
export interface MacroCandidate {
	readonly kind: string;
	readonly scope: 'Public' | 'Private' | 'Friend';
	readonly name: string;
	readonly parameters: readonly Pick<Parameter, 'optional' | 'paramArray'>[];
}

/** The Macros dialog rules of one host, for one module. */
export class MacroListing {
	readonly #rules: HostRules;
	readonly #listsModule: boolean;

	constructor(
		host: MacroHost,
		private readonly moduleKind: ModuleKind,
		private readonly moduleName: string | null,
		privateModule: boolean,
	) {
		this.#rules = RULES[host];
		this.#listsModule =
			(moduleKind === 'standard' && !privateModule) ||
			(moduleKind === 'document' && this.#rules.documentMacros);
	}

	/**
	 * The name the Macros dialog shows for the procedure, or null when it is not listed. A macro is
	 * a Sub that is not Private and can be called without arguments: every parameter is Optional
	 * and none is a ParamArray (Excel, Word, PowerPoint and Visio all list `Sub A(Optional x)`).
	 */
	macroName(procedure: MacroCandidate): string | null {
		const callable = procedure.parameters.every((p) => p.optional && !p.paramArray);
		if (
			!this.#listsModule ||
			procedure.kind !== 'Sub' ||
			procedure.scope === 'Private' ||
			!callable
		)
			return null;
		const qualify =
			this.moduleName &&
			((this.moduleKind === 'document' && this.#rules.qualifyDocumentMacros) ||
				(this.moduleKind === 'standard' && this.#rules.qualifyStandardMacros));
		return qualify ? `${this.moduleName}.${procedure.name}` : procedure.name;
	}
}
