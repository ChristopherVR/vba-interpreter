// The playground page's engine and starting module: what a visitor sees first must work.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyze, runMacro } from '../.vitepress/theme/playground/engine';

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
			{ line: 2, message: 'Block If without End If', severity: 'error' },
		]);
		const outcome = await runMacro(broken, 'Oops', { print: () => {}, ui: noUi });
		expect(outcome.status).toBe('compile');
	});
});
