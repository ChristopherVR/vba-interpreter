// How each host's Macros dialog lists the procedures of a module, as observed in Excel, Word and
// PowerPoint (`__fixtures__/office-macros.json`). Visio has not been observed. It uses the generic
// rules, which agree with what Microsoft documents: "Visio displays public procedures of modules
// and the ThisDocument class module that take no arguments on the Macros submenu", and private ones
// appear in no menu or dialog ("Creating a VBA Project",
// https://learn.microsoft.com/en-us/previous-versions/office/developer/office-xp/aa201751(v=office.10)).
// Optional parameters, `Friend`, `Option Private Module` and qualified names are not documented.
import type { ModuleKind } from '../ast/module';
import type { Parameter } from '../ast/declarations';

/**
 * The Office application whose Macros dialog rules apply. `generic` lists document-module Subs
 * by their bare name, as Word does; Visio uses these rules too.
 */
export type MacroHost = 'excel' | 'word' | 'powerpoint' | 'visio' | 'generic';

interface HostRules {
	/** Whether Subs of document modules (`ThisWorkbook`, `Sheet1`, `ThisDocument`) are listed. */
	readonly documentMacros: boolean;
	/** Whether a document module's macros are shown as `Module.Name` (Excel: `ThisWorkbook.Foo`). */
	readonly qualifyDocumentMacros: boolean;
}

const RULES: Readonly<Record<MacroHost, HostRules>> = {
	excel: { documentMacros: true, qualifyDocumentMacros: true },
	word: { documentMacros: true, qualifyDocumentMacros: false },
	// PowerPoint projects have no document modules.
	powerpoint: { documentMacros: false, qualifyDocumentMacros: false },
	visio: { documentMacros: true, qualifyDocumentMacros: false },
	generic: { documentMacros: true, qualifyDocumentMacros: false },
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
	 * and none is a ParamArray (Excel, Word and PowerPoint all list `Sub A(Optional x)`).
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
			this.moduleKind === 'document' && this.#rules.qualifyDocumentMacros && this.moduleName;
		return qualify ? `${this.moduleName}.${procedure.name}` : procedure.name;
	}
}
