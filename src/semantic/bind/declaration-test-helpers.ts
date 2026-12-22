// Test helpers: binds snippets of source and lists the compile errors.
import type { ModuleKind } from '../../lang/index';
import { bindProgram, type BindOptions } from './program';

const lines = (source: string): string =>
	source
		.trim()
		.split(/\s*\n\s*/)
		.join('\r\n') + '\r\n';

/** `[module]: message @line` of each error, for modules given as `Name` or `Name:kind`. */
export function errorsOf(modules: Record<string, string>, options: BindOptions = {}): string[] {
	const inputs = Object.entries(modules).map(([key, source]) => {
		const [name = '', kind = 'standard'] = key.split(':');
		return { name, kind: kind as ModuleKind, source: lines(source) };
	});
	return bindProgram(inputs, options)
		.diagnostics.filter((d) => d.severity === 'error')
		.map((d) => `${d.module}: ${d.message} @${d.span.start.line}`);
}

/** The errors of one standard module in line order, without the module's name. */
export const standard = (source: string, options: BindOptions = {}): string[] =>
	errorsOf({ M: source }, options)
		.map((e) => e.slice(3))
		.sort((a, b) => lineOf(a) - lineOf(b));

const lineOf = (error: string): number => Number(error.slice(error.lastIndexOf('@') + 1));
