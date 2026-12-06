// Build-time data for the home page: the conformance figures, from the corpus and its test.
import { corpusStatus } from '../../../scripts/docs-data.mjs';

export interface StatusData {
	readonly passing: number;
	readonly total: number;
	readonly excel: string;
}

export default {
	load(): StatusData {
		const status = corpusStatus();
		return { passing: status.passing, total: status.total, excel: status.capture.excel };
	},
};
