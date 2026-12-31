// `CVar` of an object and text functions of an error value, as Excel answers.
import { describe, expect, it } from 'vitest';
import { createInterpreter } from './program';

const CELL = `Public Property Get Value()
Attribute Value.VB_UserMemId = 0
    Value = 5
End Property`;

async function run(body: string): Promise<string[]> {
	const lines: string[] = [];
	const crlf = (s: string): string => s.replace(/\r?\n/g, '\r\n');
	const p = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source: crlf(`Sub Main()\n${body}\nEnd Sub`) },
			{ name: 'Cell', kind: 'class', source: crlf(CELL) },
		],
		session: { debug: { print: (l) => lines.push(l) } },
	});
	expect(await p.run('Main')).toMatchObject({ status: 'completed' });
	return lines;
}

describe('functions of a value', () => {
	it('keeps the object CVar is given', async () => {
		const lines = await run(`    Dim c As New Collection, k As New Cell, v, w
    Set v = CVar(c): Debug.Print TypeName(v); v Is c
    Set w = CVar(k): Debug.Print TypeName(w); w Is k
    w = CVar(k): Debug.Print TypeName(w); w
    Debug.Print TypeName(CVar(v)); " "; TypeName(CVar(Nothing)); CVar(k) + 1`);
		expect(lines).toEqual(['CollectionTrue', 'CellTrue', 'Integer 5 ', 'Collection Nothing 6 ']);
	});

	it.each(['Format(x)', 'Format$(x, "0")', 'StrConv(x, 1)', 'x Like "E*"'])(
		'raises error 13 for %s of an error value',
		async (call) => {
			const lines = await run(`    Dim x, r
    x = CVErr(5)
    On Error Resume Next
    r = ${call}
    Debug.Print Err.Number`);
			expect(lines).toEqual([' 13 ']);
		},
	);
});
