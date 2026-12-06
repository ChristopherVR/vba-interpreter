// Messages between the playground page and its Worker. Only plain data crosses the boundary.
import type { VbaRunStatus } from 'vba-interpreter';

/** One coloured run of the source, from the library's own highlighter. */
export interface Token {
	readonly kind: string;
	readonly start: number;
	readonly end: number;
}

/** A problem the parser or binder found, in the VBA editor's wording. */
export interface Problem {
	readonly line: number;
	readonly message: string;
	readonly severity: 'error' | 'warning';
}

/** What the page shows about the source before anything runs. */
export interface Analysis {
	readonly macros: readonly { readonly name: string; readonly canRun: boolean }[];
	readonly problems: readonly Problem[];
	readonly tokens: readonly Token[];
}

/** A cell the macro left a value in. */
export interface CellValue {
	readonly address: string;
	readonly row: number;
	readonly column: number;
	readonly text: string;
}

/** How a run ended, with the sheet it left behind. */
export interface Outcome {
	readonly status: VbaRunStatus;
	readonly detail: string;
	readonly cells: readonly CellValue[];
	readonly steps: number;
}

/** A question the macro asks the visitor (MsgBox or InputBox). */
export type Question =
	| {
			readonly kind: 'msgbox';
			readonly prompt: string;
			readonly buttons: number;
			readonly title: string;
	  }
	| {
			readonly kind: 'inputbox';
			readonly prompt: string;
			readonly title: string;
			readonly defaultText: string;
	  };

export type ToWorker =
	| { readonly type: 'analyze'; readonly id: number; readonly source: string }
	| { readonly type: 'run'; readonly id: number; readonly source: string; readonly macro: string }
	| { readonly type: 'answer'; readonly id: number; readonly value: number | string | null };

export type FromWorker =
	| { readonly type: 'analysis'; readonly id: number; readonly analysis: Analysis }
	| { readonly type: 'print'; readonly line: string }
	| { readonly type: 'ask'; readonly id: number; readonly question: Question }
	| { readonly type: 'done'; readonly id: number; readonly outcome: Outcome };
