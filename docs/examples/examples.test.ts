// Runs every code example of the documentation site, so an API change that breaks one fails CI.
// - `docs/examples/<name>.ts` is a script that imports the package by name (aliased to the source
//   in vitest.config.ts) and logs its results; `<name>.output.txt` is what it must log. Pages show
//   both with VitePress snippet imports (`<<< @/examples/<name>.ts`).
// - `docs/examples/vba/<name>.bas` is a standard module whose `Main` prints with Debug.Print;
//   `<name>.output.txt` holds the lines it must print. Pages show it with a Run button that runs
//   it through the playground's engine, which this test uses too.
// - `docs/examples/typecheck-only/` holds snippets that need a browser or Worker; they are only
//   type-checked (`bun run typecheck`).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { analyze, runMacro } from '../.vitepress/theme/playground/engine';

const here = fileURLToPath(new URL('.', import.meta.url));
const read = (file: string): string => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const expectedOutput = (file: string): string => read(file).replace(/\n$/, '');

/** Formats what an example logs the way the output files show it. */
function show(value: unknown): string {
	if (typeof value === 'string') return value;
	return JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
}

const noUi = {
	msgBox: () => Promise.reject(new Error('unexpected MsgBox')),
	inputBox: () => Promise.reject(new Error('unexpected InputBox')),
};

const scripts = readdirSync(here)
	.filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.endsWith('.d.ts'))
	.sort();
const modules = readdirSync(join(here, 'vba'))
	.filter((f) => f.endsWith('.bas'))
	.sort();

describe('documentation examples', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('finds the examples', () => {
		expect(scripts.length).toBeGreaterThan(10);
		expect(modules.length).toBeGreaterThan(2);
	});

	for (const file of scripts) {
		it(`${file} logs what its output file shows`, async () => {
			const lines: string[] = [];
			vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
				lines.push(args.map(show).join(' '));
			});
			await import(pathToFileURL(join(here, file)).href);
			expect(lines.join('\n')).toBe(
				expectedOutput(join(here, file.replace(/\.ts$/, '.output.txt'))),
			);
		});
	}

	for (const file of modules) {
		// Through the engine of the site's Run buttons and playground, so what a Run button
		// prints is what the page shows next to the code.
		it(`vba/${file} prints what its output file shows when run on the site`, async () => {
			const source = read(join(here, 'vba', file));
			expect(analyze(source).problems.filter((p) => p.severity === 'error')).toEqual([]);
			const lines: string[] = [];
			const outcome = await runMacro(source, 'Main', { print: (l) => lines.push(l), ui: noUi });
			expect(outcome.detail).toBe('');
			expect(outcome.status).toBe('completed');
			expect(lines.join('\n')).toBe(
				expectedOutput(join(here, 'vba', file.replace(/\.bas$/, '.output.txt'))),
			);
		});
	}
});
