// Spc and Tab with and without an output line width, as the reference's Spc, Tab and Width #
// pages describe them.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { printLine, vStr, type PrintPart, type VbaFileSystem } from '../runtime/index';
import { spcMove, tabMove } from '../runtime/print-position';
import { createInterpreter } from './program';

async function run(source: string, files: VbaFileSystem = new MemoryFileSystem(), limits = {}) {
	const out: string[] = [];
	const body = /^\s*sub main/im.test(source) ? source : `Sub Main()\n${source}\nEnd Sub`;
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: body.replace(/\n/g, '\r\n') }],
		session: { platform: browserPlatform({ files }), debug: { print: (l) => out.push(l) } },
		limits,
	});
	const result = await p.run('Main');
	return { out, result };
}

const sp = (n: number) => ' '.repeat(n);
const line = (parts: PrintPart[], width: number) => printLine(parts, undefined, 0, width).text;
const text = (s: string): PrintPart => ({ value: vStr(s) });

describe('Spc and Tab in an output line width', () => {
	it('reduce a move longer than the line to its remainder', () => {
		// The pages' own examples: position 24 and Spc(90) go on at 34, Tab(90) at column 10.
		expect(line([{ tab: 24 }, { spc: 90 }, text('x')], 80)).toBe(`${sp(33)}x`);
		expect(line([{ tab: 90 }, text('y')], 80)).toBe(`${sp(9)}y`);
		expect(line([text('abc'), { tab: 82 }, text('y')], 80)).toBe('abc\r\n y');
		expect(line([{ tab: 160 }, text('y')], 80)).toBe('y');
		expect(line([{ tab: 80 }, text('y')], 80)).toBe(`${sp(79)}y`);
	});

	it('carry an Spc that does not fit over to the next line', () => {
		expect(line([text('abcdefghijklmnopq'), { spc: 10 }, text('z')], 20)).toBe(
			`abcdefghijklmnopq\r\n${sp(7)}z`,
		);
		expect(line([text('abc'), { spc: 2 }, text('z')], 5)).toBe('abc  \r\nz');
		expect(spcMove(4, 30, 20)).toEqual({ newLine: true, spaces: 4 });
	});

	it('leave a file line whole for the reference example', async () => {
		const files = new MemoryFileSystem();
		await run(
			'Open "w" For Output As #1: Width #1, 80\nPrint #1, Tab(24); Spc(90); "x"\nPrint #1, Tab(90); "y"',
			files,
		);
		expect(files.readText('w')).toBe(`${sp(33)}x\r\n${sp(9)}y\r\n`);
	});
});

describe('Spc and Tab without a width', () => {
	it('go as far as asked', async () => {
		const files = new MemoryFileSystem();
		await run(
			'Open "w" For Output As #1: Print #1, "a"; Spc(1500); "x": Print #1, Tab(2000); "y"',
			files,
		);
		expect(
			files
				.readText('w')
				?.split('\r\n')
				.map((l) => l.length),
		).toEqual([1502, 2000, 0]);
		expect(tabMove(-3, 0, 0)).toEqual({ newLine: false, spaces: 0 });
		expect(spcMove(-3, 5, 0)).toEqual({ newLine: false, spaces: 0 });
	});

	it('stay under the string limit (error 14), however many there are', async () => {
		const { out } = await run(
			`On Error Resume Next
			Open "w" For Output As #1
			Print #1, Spc(2000000000): Debug.Print Err.Number: Err.Clear
			Print #1, Tab(2000000000): Debug.Print Err.Number: Err.Clear
			Print #1, Spc(600); Spc(600): Debug.Print Err.Number: Err.Clear
			Print #1, Spc(900): Debug.Print Err.Number; LOF(1)`,
			undefined,
			{ maxStringLength: 1000 },
		);
		expect(out).toEqual([' 14 ', ' 14 ', ' 14 ', ' 0  902 ']);
	});
});
