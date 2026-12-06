// The playground page's engine and starting module: what a visitor sees first must work.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze, inspect, MAX_TREE_NODES, runMacro } from '../.vitepress/theme/playground/engine';
import { readShareHash, shareHash } from '../.vitepress/theme/playground/share';

const start = readFileSync(
	new URL('../.vitepress/theme/playground/start.bas', import.meta.url),
	'utf8',
);

const noUi = {
	msgBox: () => {
		throw new Error('unexpected MsgBox');
	},
	inputBox: () => {
		throw new Error('unexpected InputBox');
	},
};

describe('playground', () => {
	it('lists the starting macros with no problems', () => {
		const analysis = analyze(start);
		expect(analysis.macros).toEqual([
			{ name: 'Squares', canRun: true },
			{ name: 'Greet', canRun: true },
			{ name: 'Forever', canRun: true },
		]);
		expect(analysis.problems).toEqual([]);
		expect(analysis.tokens.some((t) => t.kind === 'keyword')).toBe(true);
	});

	it('runs Squares into the sheet', async () => {
		const lines: string[] = [];
		const outcome = await runMacro(start, 'Squares', { print: (l) => lines.push(l), ui: noUi });
		expect(outcome.status).toBe('completed');
		expect(lines).toEqual(['Sum of squares: 55 ']);
		expect(outcome.cells.map((c) => `${c.address}=${c.text}`)).toEqual([
			'A1=n',
			'B1=n squared',
			'A2=1',
			'B2=1',
			'A3=2',
			'B3=4',
			'A4=3',
			'B4=9',
			'A5=4',
			'B5=16',
			'A6=5',
			'B6=25',
			'B7=55',
		]);
	});

	it('asks through the UI in Greet', async () => {
		const lines: string[] = [];
		const asked: string[] = [];
		const outcome = await runMacro(start, 'Greet', {
			print: (l) => lines.push(l),
			ui: {
				inputBox: async (prompt, title, defaultText) => {
					asked.push(`${title}: ${prompt} [${defaultText}]`);
					return 'Ada';
				},
				msgBox: async (prompt, buttons) => {
					asked.push(`${prompt} (${buttons})`);
					return 6;
				},
			},
		});
		expect(outcome.status).toBe('completed');
		expect(asked).toEqual(['Greet: What is your name? [World]', 'Say hello to Ada? (36)']);
		expect(lines).toEqual(['Hello, Ada!']);
	});

	it('stops Forever at the step limit', async () => {
		const outcome = await runMacro(start, 'Forever', { print: () => {}, ui: noUi });
		expect(outcome.status).toBe('limit');
		expect(outcome.detail).toMatch(/Step limit/);
	});

	it('reports a compile error and refuses to run', async () => {
		const broken = 'Sub Oops()\n    If True Then\nEnd Sub\n';
		expect(analyze(broken).problems).toEqual([
			expect.objectContaining({ line: 2, message: 'Block If without End If', severity: 'error' }),
		]);
		const outcome = await runMacro(broken, 'Oops', { print: () => {}, ui: noUi });
		expect(outcome.status).toBe('compile');
	});

	it('times every run and counts its steps', async () => {
		const outcome = await runMacro(start, 'Squares', { print: () => {}, ui: noUi });
		expect(outcome.steps).toBeGreaterThan(0);
		expect(outcome.ms).toBeGreaterThanOrEqual(0);
	});

	it('shows the parse tree of a module', () => {
		const { tree, nodes, truncated } = inspect('Sub Hello()\n    Debug.Print "Hi"\nEnd Sub\n');
		expect(tree.kind).toBe('Module');
		expect(truncated).toBe(false);
		expect(nodes).toBeGreaterThan(3);
		const procedure = tree.children[0]!;
		expect(procedure.label).toBe('Hello');
		expect(procedure.line).toBe(1);
	});

	it('cuts the parse tree of a huge module off', () => {
		const body = Array.from({ length: 2000 }, (_, i) => `    x = ${i} + 1`).join('\n');
		const { nodes, truncated } = inspect(`Sub Big()\n${body}\nEnd Sub\n`);
		expect(truncated).toBe(true);
		expect(nodes).toBeLessThanOrEqual(MAX_TREE_NODES);
	});

	it('carries code and macro in a link hash and reads them back', () => {
		const source = 'Sub Main()\n    Debug.Print "été ✓"\nEnd Sub\n';
		const hash = shareHash(source, 'Main');
		expect(hash).toMatch(/^#code=[A-Za-z0-9_-]+&macro=Main$/);
		expect(readShareHash(hash)).toEqual({ source, macro: 'Main' });
		expect(readShareHash('#code=%%%')).toBeNull();
		expect(readShareHash('')).toBeNull();
	});
});
