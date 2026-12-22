// FileSystemObject.GetStandardStream over the platform's `standardStreams`: StdIn 0, StdOut 1 and
// StdErr 2 (Microsoft's scripting reference, "GetStandardStream Method"). Office has no console, so
// what a missing stream raises (445) is this library's own answer.
import { describe, expect, it } from 'vitest';
import { browserPlatform } from '../../browser/index';
import { createInterpreter } from '../../interp/program';
import { nodePlatform } from '../../node/index';
import type { VbaStandardStreams } from '../platform';

async function run(
	lines: string[],
	standardStreams?: VbaStandardStreams,
	limits: { maxStringLength?: number; maxMillis?: number } = {},
) {
	const out: string[] = [];
	const p = createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: [
					'Sub Main()',
					'  Dim fso As Object, t As Object',
					'  Set fso = CreateObject("Scripting.FileSystemObject")',
					...lines,
					'End Sub',
				].join('\r\n'),
			},
		],
		session: {
			debug: { print: (l) => out.push(l) },
			platform: browserPlatform(standardStreams ? { standardStreams } : {}),
		},
		limits,
	});
	return { result: await p.run('Main'), out };
}

const feed = (pieces: string[], wait = false) => {
	const list = [...pieces];
	return () => {
		const next = list.shift() ?? '';
		return wait ? Promise.resolve(next) : next;
	};
};

describe('FileSystemObject.GetStandardStream', () => {
	it('raises 445 for a stream the platform does not have, 5 for another number', async () => {
		const lines = [0, 1, 2, 3].map(
			(n) =>
				`  On Error Resume Next: Set t = fso.GetStandardStream(${n}): Debug.Print Err.Number: Err.Clear`,
		);
		expect((await run(lines)).out).toEqual([' 445 ', ' 445 ', ' 445 ', ' 5 ']);
		expect((await run(lines, { stdout: () => undefined })).out[1]).toBe(' 0 ');
	});

	it.each([false, true])('reads input piece by piece (waiting: %s)', async (wait) => {
		const pieces = ['one\r', '\ntw', 'o\r\nthree', ' four\r\n\r\nrest', ' of it'];
		const { result, out } = await run(
			[
				'  Debug.Print TypeName(fso.GetStandardStream(0))',
				// Each call goes on where the last stream stopped.
				'  Debug.Print fso.GetStandardStream(0).ReadLine',
				'  Debug.Print fso.GetStandardStream(0).ReadLine',
				'  Set t = fso.GetStandardStream(0)',
				'  Debug.Print t.Read(5); t.Line; t.Column; t.AtEndOfLine',
				'  t.Skip 1: Debug.Print t.ReadLine; t.AtEndOfLine',
				'  t.SkipLine: Debug.Print t.ReadAll; t.AtEndOfStream',
				'  On Error Resume Next',
				'  Debug.Print t.ReadLine: Debug.Print Err.Number: Err.Clear',
				'  t.Write "x": Debug.Print Err.Number: Err.Clear',
				'  t.Close: Debug.Print t.AtEndOfStream: Debug.Print Err.Number',
			],
			{ stdin: feed(pieces, wait) },
		);
		expect(result.status).toBe('completed');
		expect(out).toEqual([
			'TextStream',
			'one',
			'two',
			'three 3  6 False',
			'fourTrue',
			'rest of itTrue',
			' 62 ',
			' 54 ',
			' 91 ',
		]);
	});

	it('asks for no more input than a member needs', async () => {
		let calls = 0;
		const stdin = () => `line ${++calls}\r\n`;
		const { out } = await run(['  Debug.Print fso.GetStandardStream(0).ReadLine'], { stdin });
		expect([out, calls]).toEqual([['line 1'], 1]);
	});

	it('writes output as it goes, losing what the ANSI code page has not', async () => {
		const got: string[] = [];
		const { result } = await run(
			[
				'  Set t = fso.GetStandardStream(1)',
				'  t.Write "a" & ChrW(233): t.WriteLine ChrW(12354): t.WriteBlankLines 2',
				'  fso.GetStandardStream(1, True).Write ChrW(12354)',
				'  fso.GetStandardStream(2).WriteLine "bad"',
			],
			{
				stdout: async (s) => void got.push(s),
				stderr: (s) => void got.push(`err:${s}`),
			},
		);
		expect(result.status).toBe('completed');
		expect(got).toEqual(['aé', '?\r\n', '\r\n\r\n', 'あ', 'err:bad\r\n']);
	});

	it('bounds endless input by the string limit and the time limit', async () => {
		const read = ['  Debug.Print Len(fso.GetStandardStream(0).ReadAll)'];
		const big = await run(read, { stdin: () => 'x'.repeat(100) }, { maxStringLength: 1000 });
		expect(big.result).toMatchObject({ status: 'runtime', error: { number: 14 } });
		let calls = 0;
		const slow = () =>
			new Promise<string>((r) => {
				calls++;
				setTimeout(() => r('x'), 5);
			});
		const late = await run(read, { stdin: slow }, { maxMillis: 60 });
		expect(late.result.status).not.toBe('completed');
		const seen = calls;
		await new Promise((r) => setTimeout(r, 40));
		expect(calls - seen).toBeLessThanOrEqual(1);
	});

	it('is an option of the Node platform too', () => {
		const standardStreams = { stdout: () => undefined };
		expect(nodePlatform({ standardStreams }).standardStreams).toBe(standardStreams);
		expect(nodePlatform().standardStreams).toBeUndefined();
	});
});
