// What a loop or an instance holds: the temporary collection For Each walks, the objects in a
// class's array fields, and the storage of a record that is assigned as a whole.
import { describe, expect, it } from 'vitest';
import { createInterpreter } from './index';

const TRACER = {
	name: 'C',
	kind: 'class' as const,
	source: `Public N
Private Sub Class_Terminate()
Debug.Print "t" & N
End Sub`,
};
const MAKE = `Function Mk() As Collection
Dim c As New Collection, o As C, i
For i = 1 To 3
Set o = New C
o.N = i
c.Add o
Next
Set Mk = c
End Function
`;

async function run(source: string, ...classes: { name: string; source: string }[]) {
	const out: string[] = [];
	const program = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source },
			TRACER,
			...classes.map((c) => ({ ...c, kind: 'class' as const })),
		],
		session: { debug: { print: (line) => void out.push(line) } },
	});
	const outcome = await program.run('Main', []);
	expect(outcome.status, JSON.stringify(outcome)).toBe('completed');
	return out;
}

describe('For Each over a temporary collection', () => {
	it('keeps the collection and its items until the procedure ends, as in Excel (for_each_group)', async () => {
		const main = `Sub Main()
Dim x
For Each x In Mk()
Debug.Print "in" & x.N
Next
Debug.Print "after"
End Sub`;
		expect(await run(MAKE + main)).toEqual(['in1', 'in2', 'in3', 'after', 't1', 't2', 't3']);
	});

	it('releases them when the loop is left early', async () => {
		const main = `Sub Main()
Dim x
For Each x In Mk()
Exit For
Next
Set x = Nothing
Debug.Print "after"
End Sub`;
		expect((await run(MAKE + main)).sort()).toEqual(['after', 't1', 't2', 't3']);
	});

	it('terminates an item the body removes when the loop moves on', async () => {
		const main = `Sub Main()
Dim c, x
Set c = Mk()
For Each x In c
c.Remove 1
Debug.Print "in" & x.N
Next
Set x = Nothing
Debug.Print "after", c.Count
End Sub`;
		expect(await run(MAKE + main)).toEqual([
			'in1',
			't1',
			'in2',
			't2',
			'in3',
			't3',
			'after          0 ',
		]);
	});
});

it('an instance that terminates releases the objects in its array fields', async () => {
	const holder = `Private a(1) As C
Private b() As C
Public Sub Fill()
ReDim b(0)
Set a(1) = New C
a(1).N = 1
Set b(0) = New C
b(0).N = 2
End Sub`;
	const main = `Sub Main()
Dim h As H
Set h = New H
h.Fill
Set h = Nothing
Debug.Print "after"
End Sub`;
	expect(await run(main, { name: 'H', source: holder })).toEqual(['t1', 't2', 'after']);
});

it('assigning a record keeps its storage: addresses and references to its fields', async () => {
	const source = `Type Inner
A As Long
End Type
Type Outer
I As Inner
B(1) As Long
End Type
Dim One As Outer
Sub Change(ByRef n As Long, ByRef m As Long)
Dim two As Outer
two.I.A = 5
two.B(1) = 6
One = two
Debug.Print n, m
n = 7
m = 8
End Sub
Sub Main()
Dim p
p = VarPtr(One.I.A)
Change One.I.A, One.B(1)
Debug.Print One.I.A, One.B(1), p = VarPtr(One.I.A)
End Sub`;
	expect(await run(source)).toEqual([' 5             6 ', ' 7             8            True']);
});
