// Procedures that can run without the user starting them, for the trust bar's warning.
import type { ModuleMember, ProcedureDeclaration } from '../ast/declarations';
import type { ModuleKind } from '../ast/module';
import type { MacroHost } from './host-rules';

/** Why a procedure runs without the user starting it. */
export interface AutoExecInfo {
	/**
	 * `auto-macro`: a name the host runs on open, close, new or exit (`Auto_Open`, `AutoOpen`, a
	 * `Main` in an `AutoExec` module). `document-event`: an event handler of a document module
	 * (`Workbook_Open`, `Worksheet_Change`, `Document_Open`). `withevents-handler`: a handler of a
	 * `WithEvents` variable (`App_WorkbookOpen`), which runs once the variable is connected.
	 * `control-event`: a handler of an ActiveX control on the document for an event that can fire
	 * as the document opens and draws (`Frame1_Layout`, `InkPicture1_Painted`, `TextBox1_Change`).
	 */
	readonly kind: 'auto-macro' | 'document-event' | 'withevents-handler' | 'control-event';
	/** The object (`Workbook`, `Document`, `App`, a control, or the module name) and its event. */
	readonly object: string;
	/** The event (`Open`, `Change`), or the name of an auto macro (`Auto_Open`, `Main`). */
	readonly event: string;
	/**
	 * False when the host is known not to run it: Excel ignores `Auto_Open` and the other
	 * `Auto_` macros in a document module. True otherwise, also when the host is not known.
	 */
	readonly runs: boolean;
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

/**
 * ActiveX control events that can fire with no user action while a document opens or draws.
 * Form modules are left out: their controls run only once code shows the form.
 */
const AUTO_FIRING_CONTROL_EVENTS = new Map(
	['Change', 'GotFocus', 'Layout', 'Painted', 'Resize'].map((name) => [name.toLowerCase(), name]),
);
const CONTROL_EVENT = /^([A-Za-z]\w*)_([A-Za-z]+)$/;

/** Detects the procedures of one module that run without a click. */
export class AutoExecDetector {
	/** The module's `WithEvents` variables, longest first. */
	readonly #withEvents: readonly string[];

	constructor(
		members: readonly ModuleMember[],
		private readonly moduleKind: ModuleKind,
		private readonly moduleName: string | null,
		private readonly host: MacroHost,
	) {
		const names: string[] = [];
		for (const member of members)
			if (member.kind === 'VariableDeclaration')
				for (const declarator of member.declarators)
					if (declarator.withEvents) names.push(declarator.name.name);
		this.#withEvents = names.sort((a, b) => b.length - a.length);
	}

	detect(procedure: ProcedureDeclaration): AutoExecInfo | null {
		if (procedure.procedureKind !== 'Sub') return null;
		const name = procedure.name.name;
		return (
			this.#autoMacro(name) ??
			this.#withEventsHandler(name) ??
			this.#documentEvent(name) ??
			this.#controlEvent(name)
		);
	}

	#autoMacro(name: string): AutoExecInfo | null {
		const { moduleKind, moduleName } = this;
		const lower = name.toLowerCase();
		const auto = AUTO_MACROS.get(lower);
		if (auto && (moduleKind === 'standard' || moduleKind === 'document')) {
			const runs = !(
				this.host === 'excel' &&
				moduleKind === 'document' &&
				auto.startsWith('Auto_')
			);
			return { kind: 'auto-macro', object: moduleName ?? '', event: auto, runs };
		}
		const autoModule = moduleName ? AUTO_MODULES.get(moduleName.toLowerCase()) : undefined;
		if (autoModule && lower === 'main' && moduleKind === 'standard')
			return { kind: 'auto-macro', object: autoModule, event: 'Main', runs: true };
		return null;
	}

	/** `<variable>_<event>`, matching the longest `WithEvents` variable (`my_app_NewWorkbook`). */
	#withEventsHandler(name: string): AutoExecInfo | null {
		if (this.moduleKind === 'standard') return null;
		const lower = name.toLowerCase();
		for (const variable of this.#withEvents) {
			const prefix = `${variable.toLowerCase()}_`;
			if (lower.startsWith(prefix) && lower.length > prefix.length)
				return {
					kind: 'withevents-handler',
					object: variable,
					event: name.slice(prefix.length),
					runs: true,
				};
		}
		return null;
	}

	#documentEvent(name: string): AutoExecInfo | null {
		const event = DOCUMENT_EVENT.exec(name);
		if (!event || this.moduleKind !== 'document') return null;
		const object = event[1] ?? '';
		return {
			kind: 'document-event',
			object: object.charAt(0).toUpperCase() + object.slice(1).toLowerCase(),
			event: event[2] ?? '',
			runs: true,
		};
	}

	#controlEvent(name: string): AutoExecInfo | null {
		const match = CONTROL_EVENT.exec(name);
		const event = match?.[2] ? AUTO_FIRING_CONTROL_EVENTS.get(match[2].toLowerCase()) : undefined;
		if (!match || !event || this.moduleKind !== 'document') return null;
		return { kind: 'control-event', object: match[1] ?? '', event, runs: true };
	}
}
