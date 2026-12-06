// Runs every code example of the documentation site, so an API change that breaks one fails CI.
// - `docs/examples/<name>.ts` is a script that imports the package by name (aliased to the source
//   in vitest.config.ts) and logs its results; `<name>.output.txt` is what it must log. Pages show
//   both with VitePress snippet imports (`<<< @/examples/<name>.ts`).
// - `docs/examples/vba/<name>.bas` is a standard module whose `Main` prints with Debug.Print;
//   `<name>.output.txt` holds the lines it must print.
// - `docs/examples/typecheck-only/` holds snippets that need a browser or Worker; they are only
//   type-checked (`bun run typecheck`).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInterpreter } from '../../src/index';
import { makeLocale } from '../../src/runtime/index';

const here = fileURLToPath(new URL('.', import.meta.url));
const read = (file: string): string => readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const expectedOutput = (file: string): string => read(file).replace(/\n$/, '');

/** Formats what an example logs the way the output files show it. */
function show(value: unknown): string {
	if (typeof value === 'string') return value;
	return JSON.stringify(value, (_key, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
}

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
		it(`vba/${file} prints what its output file shows`, async () => {
			const lines: string[] = [];
			const program = createInterpreter({
				modules: [
					{
						name: 'Example',
						kind: 'standard',
						source: read(join(here, 'vba', file)).replace(/\n/g, '\r\n'),
					},
				],
				session: {
					debug: { print: (line) => lines.push(line) },
					locale: makeLocale({ shortDate: 'yyyy-mm-dd', dateOrder: 'ymd', dateSep: '-' }),
				},
			});
			const result = await program.run('Example.Main');
			program.dispose();
			expect(program.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
			expect(result.error).toBeUndefined();
			expect(lines.join('\n')).toBe(
				expectedOutput(join(here, 'vba', file.replace(/\.bas$/, '.output.txt'))),
			);
		});
	}
});
