// Where Resume Next goes when the statement before a Next, Loop or Wend on its line fails, as Excel
// printed it: past a loop that is on one line, and past the loops around it on that line.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

const run = async (body: string): Promise<string[]> => {
	const lines: string[] = [];
	const source = `Sub Main()
Dim i As Long, j As Long, s As String, n As Double, x As Variant, v As Variant, b As Byte
v = Array(1, 2, 3)
${body}
Debug.Print s; i; j
End Sub`;
	const vba = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: { debug: { print: (line) => lines.push(line) } },
	});
	const { error } = await vba.run('M.Main', []);
	expect(error).toBeUndefined();
	return lines.map((l) => l.trim());
};
const next = (body: string) => run(`On Error Resume Next\n${body}`);

it.each([
	['For i = 1 To 3: s = s & i: n = 6 / (i - 2): Next: s = s & "a"', '12a 2  0'],
	['For i = 1 To _\n3: s = s & i: n = 6 / (i - 2): Next: s = s & "a"', '12a 2  0'],
	['For i = 1 To 3: s = s & i: n = 6 / (i - 2): _\nNext: s = s & "a"', '12a 2  0'],
	['For Each x In v: s = s & x: n = 6 / (x - 2): Next: s = s & "a"', '12a 0  0'],
	['Do While i < 4: i = i + 1: s = s & i: n = 6 / (i - 2): Loop: s = s & "a"', '12a 2  0'],
	['Do: i = i + 1: s = s & i: n = 6 / (i - 2): Loop While i < 4: s = s & "a"', '12a 2  0'],
	['While i < 4: i = i + 1: s = s & i: n = 6 / (i - 2): Wend: s = s & "a"', '12a 2  0'],
	['For i = 1 To 3: For j = 1 To 3: s = s & j: n = 6 / (j - 2): Next: Next', '12 1  2'],
	['For i = 1 To 3: For j = 1 To 3: s = s & j: n = 6 / (j - 2): Next j, i', '12 1  2'],
	['For i = 1 To 3\nFor j = 1 To 3: s = s & j: n = 6 / (j - 2): Next: Next', '121212 4  2'],
	['For i = 1 To 3: For b = 254 To 255: s = s & i: Next: Next', '11 1  0'],
	['For i = 1 To 3: Do: s = s & i: Loop While 1 / (i - 2) > 0: Next', '12 2  0'],
])('leaves the loops on the line: %s', async (body, printed) => {
	expect(await next(body)).toEqual([printed]);
});

it.each([
	['For i = 1 To 3: s = s & i: n = 6 / (i - 2)\nNext', '123 4  0'],
	['For i = 1 To 3\ns = s & i: n = 6 / (i - 2): Next', '123 4  0'],
	['For i = 1 To 3: s = s & i: n = 6 / (i - 2): : Next', '123 4  0'],
	['For i = 1 To 3: s = s & i: With New Collection: n = 6 / (i - 2): End With: Next', '123 4  0'],
	['For i = 1 To 3: For b = 254 To 255: s = s & i: Next\nNext', '112233 4  0'],
])('goes on with the next turn: %s', async (body, printed) => {
	expect(await next(body)).toEqual([printed]);
});

it('does the same for the Resume Next of a handler', async () => {
	const body = 'On Error GoTo H\nFor i = 1 To 3: s = s & i: n = 6 / (i - 2): Next: s = s & "a"\n';
	const handler = 'Debug.Print s; i; j\nExit Sub\nH: s = s & "h": Resume Next';
	expect(await run(body + handler)).toEqual(['12ha 2  0']);
});

it('keeps the array of a For Each locked that it leaves', async () => {
	const body = `Dim a() As Long
ReDim a(3)
For Each x In a: n = 1 / 0: Next
Err.Clear
ReDim a(5)
Debug.Print Err.Number; UBound(a)`;
	expect((await next(body))[0]).toBe('10  3');
});
