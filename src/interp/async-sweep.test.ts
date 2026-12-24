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
		modules: [
			{ name: 'M', kind: 'standard', source: `${PROCEDURES}Sub Main()\n${body}\nEnd Sub\n` },
			{ name: 'Adder', kind: 'class', source: 'Sub Bump(n As Long): n = n + 1: End Sub' },
		],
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
	'Dim i: For i = 1 To 3: Set i = Cell: Debug.Print TypeName(i): Next: Debug.Print i',
	'Debug.Print Twice(Cell); Named(n:=Cell); Twice((Cell))',
	'Dim v, o As Object: Set o = New Adder: Set v = Cell: o.Bump (v): Debug.Print TypeName(v); v',
	'Twice(Cell) = Cell: Debug.Print stored',
];

const PROCEDURES = `Dim stored
Property Get Twice(ByVal n As Long) As String: Twice = n * 2: End Property
Property Let Twice(ByVal n As Long, ByVal s As String): stored = s & n: End Property
Function Named(Optional s, Optional n As Integer) As Integer: Named = n: End Function
`;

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

describe('an As New place whose Class_Initialize waits on its host', () => {
	const CLASS = `Public N
Private Sub Class_Initialize()
  N = Host.Num()
End Sub`;
	const CASES = [
		'Dim a(2) As New C, i: i = 1: Debug.Print a(1).N; a(i + 1).N',
		'Dim r As T: Debug.Print r.O.N: r.O.N = 5: Debug.Print r.O.N',
		'With r2.O: Debug.Print .N: End With',
		'Dim o As New C: Show o: Set o = Nothing: Show o',
		'Dim a(2) As New C, r As T: Show a(0): Show r.O',
		'Dim o As New C: Debug.Print TypeName(Host.Same(o))',
		'Dim a(1) As New C: Debug.Print TypeName(Host.Same(a(0)))',
		'Dim a(1) As New C, r As T, o As New C: Each_ a(0), r.O, o',
		'Dim a(1) As New C, r As T: Debug.Print TypeName(Host.Same(x:=a(0))); TypeName(Host.Same(x:=r.O))',
	];
	const main = async (body: string, later: boolean) => {
		const out: string[] = [];
		const answer = (v: Value) => (later ? Promise.resolve(v) : v);
		const Host = hostClass<null>({
			name: 'Host',
			members: {
				Num: { get: () => answer(vLng(3)) },
				Same: { params: ['x'], get: (_s, [x]) => answer(x as Value) },
			},
		})(null);
		const r = await createInterpreter({
			modules: [
				{
					name: 'M',
					kind: 'standard',
					source: `Type T
  O As New C
End Type
Dim r2 As T
Sub Show(x): Debug.Print x.N: End Sub
Sub Each_(ParamArray p())
  Dim i: Debug.Print UBound(p)
  For i = 0 To 2: Debug.Print p(i).N: Show p(i): Next
End Sub
Sub Main()
${body}
End Sub`,
				},
				{ name: 'C', kind: 'class', source: CLASS },
			],
			globals: { Host },
			session: { debug: { print: (line: string) => void out.push(line) } },
		}).run('Main');
		return { out, error: r.error?.number };
	};
	it.each(CASES)('%s', async (body) => {
		const sync = await main(body, false);
		expect(sync.error).toBeUndefined();
		expect(sync.out.length).toBeGreaterThan(0);
		expect(await main(body, true)).toEqual(sync);
	});
});
