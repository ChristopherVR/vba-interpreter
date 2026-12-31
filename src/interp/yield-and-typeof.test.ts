import { expect, it } from 'vitest';
import { createInterpreter } from './program';

type Modules = Parameters<typeof createInterpreter>[0]['modules'];

async function lines(modules: Modules): Promise<string[]> {
	const out: string[] = [];
	const session = { debug: { print: (line: string) => void out.push(line) } };
	const result = await createInterpreter({ modules, session }).run('M.Main');
	expect(result.error).toBeUndefined();
	return out;
}

it('lets other work run in a loop with DoEvents, without waiting for the timer each time', async () => {
	let ticks = 0;
	const host = setInterval(() => ticks++, 5);
	const start = Date.now();
	const source = `Sub Main()
    Dim i As Long, t As Single
    For i = 1 To 5000: DoEvents: Next
    t = Timer
    Do While Timer < t + 0.1: DoEvents: Loop
    Debug.Print i; DoEvents()
End Sub
`;
	const out = await lines([{ name: 'M', kind: 'standard', source }]);
	clearInterval(host);
	expect(out.map((l) => l.trim())).toEqual(['5001  0']);
	expect(ticks).toBeGreaterThan(0);
	// One timer tick for each would be 75 seconds on Windows, 5 elsewhere.
	expect(Date.now() - start).toBeLessThan(4000);
});

it('answers TypeOf for a Variant that holds no object', async () => {
	const source = `Sub Main()
    Dim v As Variant
    For Each v In Array(5, "s", Null, Empty, New K)
        Debug.Print TypeOf v Is K; TypeOf v Is Collection; TypeOf v Is Object
    Next
    On Error Resume Next
    Set v = Nothing
    If TypeOf v Is K Then v = 1
    Debug.Print Err.Number
End Sub
`;
	const out = await lines([
		{ name: 'M', kind: 'standard', source },
		{ name: 'K', kind: 'class', source: 'Public N As Long\n' },
	]);
	expect(out).toEqual([...Array(4).fill('FalseFalseFalse'), 'TrueFalseTrue', ' 91 ']);
});
