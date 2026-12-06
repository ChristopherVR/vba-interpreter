// Types of scripts/docs-data.mjs, for the docs tests.
export interface CorpusCapture {
	readonly excel: string;
	readonly culture: string;
	readonly shortDate: string;
	readonly capturedOn: string;
	readonly [key: string]: string;
}

export function readCorpus(): { cases: string[]; capture: CorpusCapture };
export function readKnownGaps(): Record<string, string>;
export function corpusStatus(): {
	cases: string[];
	capture: CorpusCapture;
	gaps: Record<string, string>;
	total: number;
	passing: number;
};
