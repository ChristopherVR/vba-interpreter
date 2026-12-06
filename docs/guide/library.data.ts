// Build-time data for the Compatibility page: VBA's library as the binder and both executors see
// it, read from the source so the page lists exactly what is implemented.
import * as fileSystem from '../../src/runtime/filesystem';
import {
	LIBRARY_CONSTANTS,
	LIBRARY_FUNCTIONS,
	type LibraryFunction,
} from '../../src/semantic/index';

export interface LibraryRow {
	readonly name: string;
	readonly params: string;
	readonly returns: string;
	readonly notes: string;
}

/** Runtime exports that always refuse: the file system, and these from VBA.Interaction. */
const REFUSED = new Set([
	...Object.keys(fileSystem),
	'shell',
	'sendKeys',
	'appActivate',
	'createObject',
	'getObject',
	'getSetting',
	'saveSetting',
	'deleteSetting',
	'getAllSettings',
]);

/** InStr's leading Start is optional and not counted in `required`. */
const isOptional = (f: LibraryFunction, i: number): boolean =>
	f.leadingOptional ? i === 0 || i > f.required : i >= f.required;

export default {
	load() {
		const functions: LibraryRow[] = LIBRARY_FUNCTIONS.map((f) => ({
			name: f.name,
			params: f.params
				.map((p, i) => (isOptional(f, i) ? `[${p}]` : p))
				.map((p, i, all) => (f.paramArray && i === all.length - 1 ? `ParamArray ${p}` : p))
				.join(', '),
			returns: f.returns.kind === 'scalar' ? f.returns.name : 'Variant',
			notes: [
				f.runtime !== null && REFUSED.has(f.runtime) ? 'refused (error 445 or 429)' : '',
				f.async ? 'may wait for the host' : '',
				f.statement ? 'statement' : '',
			]
				.filter(Boolean)
				.join(', '),
		})).sort((a, b) => a.name.localeCompare(b.name));
		const constants = LIBRARY_CONSTANTS.map((c) => c.name).sort((a, b) => a.localeCompare(b));
		return { functions, constants };
	},
};
