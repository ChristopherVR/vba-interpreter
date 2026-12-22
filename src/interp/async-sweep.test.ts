// Every place that reads a default member gives the same result when the answer comes later.
import { describe, expect, it } from 'vitest';
import { hostClass, vLng, type Value } from '../runtime/index';
import { createInterpreter } from './program';

async function run(body: string, async: boolean) {
	const out: string[] = [];
	const cell = hostClass({
		name: 'Cell',
		defaultMember: 'Value',
		members: { Value: { get: () => (async ? Promise.resolve<Value>(vLng(3)) : vLng(3)) } },
	})({});
	const r = await createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source: `Sub Main()\n${body}\nEnd Sub\n` }],
		globals: { Cell: { ...cell, async } },
		session: { debug: { print: (line: string) => void out.push(line) } },
	}).run('Main');
	return { out, error: r.error?.number };
}

const STATEMENTS = [
	'Debug.Print Cell; Tab(Cell + 6); 1; Spc(Cell); 2',
	'Debug.Print Tab(Cell); 1; Spc(Cell); 2',
	'ReDim a(Cell): Debug.Print UBound(a)',
	'ReDim a(Cell To 5): Debug.Print LBound(a)',
	'Dim a(5) As Long: a(Cell) = Cell: Debug.Print a(3)',
	'Dim a(5, 5): a(Cell, Cell) = Cell: Debug.Print a(3, 3); a(Cell, 3)',
	'Dim n: For n = Cell To Cell + 2 Step Cell: Debug.Print n: Next',
	'Dim n As Long: For n = 1 To Cell: Debug.Print n: Next',
	'Select Case Cell: Case 1 To 2: Debug.Print 1: Case Cell: Debug.Print 2: End Select',
	'Select Case 3: Case Is > Cell: Debug.Print 1: Case Cell To 9: Debug.Print 2: End Select',
	'Dim s As String: s = "abcdef": Mid(s, Cell, Cell) = "xyz": Debug.Print s',
	'Dim s As String * 5: s = Cell: Debug.Print s & "|": LSet s = Cell: RSet s = Cell: Debug.Print s',
	'On Cell GoTo A, B, C',
	'On Error Resume Next: Error Cell: Debug.Print Err.Number',
	'On Error Resume Next: Err.Raise Cell: Debug.Print Err.Number',
	'Dim n As Integer: n = 1: Do While n < Cell: n = n + 1: Loop: Debug.Print n: While n > Cell: Wend',
	'If Cell Then Debug.Print 1 Else Debug.Print 2',
	'If Not Cell = 3 Then Debug.Print 1 Else Debug.Print Not Cell; -Cell; Cell ^ Cell; Cell Like "3"',
	'Dim c As New Collection: c.Add 5, "k": c.Add 6: c.Add 7: Debug.Print c(Cell); c.Item(Cell)',
	'Dim d As Object: Set d = CreateObject("Scripting.Dictionary"): d(3) = Cell: Debug.Print d(3)',
	'Debug.Print Join(Array(Cell, 1), "-"); Cell & Cell; Array(4, 5, 6, 7)(Cell)',
	'Dim v As Variant: v = Cell: Debug.Print v; TypeName(v)',
	'Debug.Print Assert(Cell): Debug.Print 2',
	'Debug.Assert Cell: Debug.Print 1',
	'Static s As Date: s = Cell: Debug.Print s: Dim b() As Byte: b = CStr(Cell): Debug.Print UBound(b)',
];

describe('a default member that answers later', () => {
	it.each(STATEMENTS)('%s', async (statement) => {
		const body = `${statement.replace('Assert(Cell)', 'Abs(Cell)')}
Exit Sub
A: Debug.Print "A": Exit Sub
B: Debug.Print "B": Exit Sub
C: Debug.Print "C"`;
		const sync = await run(body, false);
		expect(sync.out.length).toBeGreaterThan(0);
		expect(await run(body, true)).toEqual(sync);
	});
});
