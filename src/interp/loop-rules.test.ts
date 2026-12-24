// The run-time errors of For and For Each: a jump into the body (92), a Null bound (94), and the
// Variant whose array a For Each walks (10). Pages: "For loop not initialized (Error 92)",
// "Invalid use of Null (Error 94)", "This array is fixed or temporarily locked (Error 10)".
import { describe, expect, it } from 'vitest';
import { createInterpreter } from './program';

const run = async (body: string, basic = false) => {
	const out: string[] = [];
	const source = `Sub Main()\n${body}\nEnd Sub`.replace(/\n/g, '\r\n');
	const p = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source, ...(basic ? { basic } : {}) }],
		session: { debug: { print: (l: string) => void out.push(l.trim()) } },
		limits: { maxSteps: 10_000 },
	});
	expect(p.diagnostics).toEqual([]);
	const r = await p.run('Main');
	return { out, error: r.error?.number ?? 0, status: r.status };
};

describe('a jump into a loop', () => {
	it('raises 92 at the Next of a For', async () => {
		const r = await run('Dim i\nGoTo L\nFor i = 1 To 3\nL: Debug.Print "in"\nNext');
		expect(r).toMatchObject({ out: ['in'], error: 92 });
	});
	it('raises 92 at the Next of a For Each', async () => {
		const r = await run('Dim v\nGoTo L\nFor Each v In Array(1, 2)\nL: Debug.Print "in"\nNext');
		expect(r).toMatchObject({ out: ['in'], error: 92 });
	});
	it.each(['For i = 1 To 3', 'For Each i In Array(1, 2)'])(
		'goes on after %s under Resume Next',
		async (head) => {
			const r = await run(
				`Dim i\nOn Error Resume Next\nGoTo L\n${head}\nL: Debug.Print "in"\nNext\nDebug.Print Err.Number`,
			);
			expect(r).toMatchObject({ out: ['in', '92'], status: 'completed' });
		},
	);
	it('allows leaving a loop and coming back', async () => {
		const r = await run(
			'Dim i\nFor i = 1 To 2\nGoTo Out\nBack:\nNext\nDebug.Print "end"\nExit Sub\nOut: Debug.Print i\nGoTo Back',
		);
		expect(r).toMatchObject({ out: ['1', '2', 'end'], error: 0 });
	});
});

describe('Null in a For statement', () => {
	it.each([
		['end', 'Dim n, c\nn = Null\nFor c = 1 To n'],
		['end with a typed counter', 'Dim n, c As Long\nn = Null\nFor c = 1 To n'],
		['start', 'Dim n, c\nn = Null\nFor c = n To 3'],
		['step', 'Dim n, c\nn = Null\nFor c = 1 To 3 Step n'],
	])('raises 94 for the %s', async (_name, head) => {
		expect(await run(`${head}\nDebug.Print "body"\nNext`)).toMatchObject({ out: [], error: 94 });
	});
	it('still takes Empty and numeric text', async () => {
		const r = await run('Dim c, e\nFor c = e To "1"\nDebug.Print c\nNext');
		expect(r).toMatchObject({ out: ['0', '1'], error: 0 });
	});
	it('ends the loop in plain Basic', async () => {
		expect(await run('Dim n, c\nn = Null\nFor c = 1 To n\nNext', true)).toMatchObject({ error: 0 });
	});
});

describe('the Variant a For Each walks', () => {
	const loop = (inside: string) => `Dim a, x\na = Array(9, 8, 7)\nFor Each x In a\n${inside}\nNext`;
	it.each(['a = 301', 'ReDim a(8)', 'ReDim Preserve a(8)', 'Erase a', 'Set a = Nothing'])(
		'refuses %s inside the loop',
		async (s) => {
			expect((await run(loop(s))).error).toBe(10);
		},
	);
	it('refuses a new value for an element that holds the array', async () => {
		const r = await run('Dim a, x\na = Array(Array(1, 2), 3)\nFor Each x In a(0)\na(0) = x\nNext');
		expect(r.error).toBe(10);
	});
	it('takes element stores, and any value once the loop has ended', async () => {
		const r = await run(
			`${loop('a(0) = x')}\nDebug.Print a(0)\nFor Each x In a\nExit For\nNext\na = 5\nDebug.Print a\na = Array(1)\nReDim a(3)\nDebug.Print UBound(a)`,
		);
		expect(r).toMatchObject({ out: ['7', '5', '3'], error: 0 });
	});
	it('is free again in the caller when an error leaves the loop', async () => {
		const p = createInterpreter({
			modules: [
				{
					name: 'M',
					kind: 'standard',
					source:
						'Dim a\r\nSub Walk()\r\nDim x\r\nFor Each x In a\r\nErr.Raise 5\r\nNext\r\nEnd Sub\r\nFunction Main()\r\na = Array(1)\r\nOn Error Resume Next\r\nWalk\r\na = 3\r\nMain = a\r\nEnd Function',
				},
			],
		});
		expect((await p.run('Main')).value).toEqual({ vt: 2, v: 3 });
	});
	it.each([
		['GoTo', 'GoTo Done'],
		['On...GoTo', 'On 1 GoTo Done'],
		['an error handler', 'On Error GoTo Done\nErr.Raise 5'],
	])('is free again when %s leaves the loop', async (_name, leave) => {
		const r = await run(
			`Dim a, x\na = Array(1, 2)\nFor Each x In a\n${leave}\nNext\nDone: a = 7\nDebug.Print a`,
		);
		expect(r).toMatchObject({ out: ['7'], error: 0 });
	});
	it('stays locked after a jump inside the loop', async () => {
		const r = await run(
			'Dim a, x\na = Array(1, 2)\nFor Each x In a\nIf x = 1 Then GoTo Continue\na = 7\nContinue:\nDebug.Print x\nNext',
		);
		expect(r).toMatchObject({ out: ['1'], error: 10 });
	});
	it.each([
		['Resume Next', 'Resume Next'],
		['Resume with a label', 'Resume Back'],
		['GoTo', 'On Error GoTo -1\nGoTo Back'],
		['GoSub', 'On Error GoTo -1\nGoSub Back'],
		['On...GoSub', 'On Error GoTo -1\nOn 1 GoSub Back'],
	])('is locked again when %s goes back into the loop', async (_name, back) => {
		const r = await run(
			`Dim a, x\na = Array(1, 2)\nOn Error GoTo Failed\nFor Each x In a\nErr.Raise 5\nBack: a = 7\nDebug.Print "taken"\nNext\nExit Sub\nFailed: Debug.Print Err.Number\nIf Err.Number = 10 Then Exit Sub\n${back}`,
		);
		expect(r).toMatchObject({ out: ['5', '10'], status: 'completed' });
	});
	it('stays locked while a GoSub routine outside the loop runs, and after it', async () => {
		const r = await run(
			'Dim a, x\na = Array(1)\nOn Error Resume Next\nFor Each x In a\nGoSub Part\na = 7\nDebug.Print Err.Number\nNext\na = 8\nDebug.Print a\nExit Sub\nPart: Err.Raise 5\nGoTo Rest\nRest: Err.Clear\na = 7\nDebug.Print Err.Number\nErr.Clear\nReturn',
		);
		expect(r).toMatchObject({ out: ['10', '10', '8'], status: 'completed' });
	});
	it('takes a value in the handler outside the loop, which goes on with the old array', async () => {
		const r = await run(
			'Dim a, x\na = Array(1, 2)\nOn Error GoTo Failed\nFor Each x In a\nDebug.Print x\nIf x = 1 Then Err.Raise 5\nNext\nDebug.Print a\nExit Sub\nFailed: a = 7\nResume Next',
		);
		expect(r).toMatchObject({ out: ['1', '2', '7'], error: 0 });
	});
	it('may be assigned in plain Basic', async () => {
		expect((await run(loop('a = 301'), true)).error).toBe(0);
	});
});
