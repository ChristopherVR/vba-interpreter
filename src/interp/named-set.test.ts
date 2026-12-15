// Desktop Excel 16.0.20625, Windows. Run Probe in a blank module with the
// following CalcWorker class. The unnamed default member is a separate case.
import { expect, it } from 'vitest';
import { vLng } from '../runtime/index';
import { createInterpreter } from './program';

const worker = `Option Explicit
Public Property Get N(ByVal i As Long) As Long
    N = i
End Property
Public Property Get V(ByVal i As Long) As Variant
    V = i
End Property
Public Property Get O(ByVal i As Long) As Object
    Set O = New Collection
End Property
Public Property Get Plain() As Long
    Plain = 2
End Property
Public Property Get PlainO() As Object
    Set PlainO = New Collection
End Property
Public Property Let Y(ByVal i As Long, ByVal amount As Long)
End Property`;

it.each([
	['Set obj.N(3) = Nothing', 450],
	['Set obj.N(i:=3) = Nothing', 450],
	['Set obj.V(3) = Nothing', 450],
	['Set obj.O(3) = Nothing', 450],
	['Set obj.O(3) = New Collection', 450],
	['Set obj.Plain = Nothing', 450],
	['Set obj.PlainO = Nothing', 450],
	['Set obj.Y(3) = Nothing', 450],
	['obj.N(3) = 2', 451],
] as const)('reports the member error for %s', async (statement, expected) => {
	const source = `Option Explicit
Public Function Probe() As Long
    On Error GoTo Failed
    Dim obj As Object
    Set obj = New CalcWorker
    ${statement}
    Exit Function
Failed:
    Probe = Err.Number
End Function`;
	const program = createInterpreter({
		modules: [
			{ name: 'Probes', kind: 'standard', source },
			{ name: 'CalcWorker', kind: 'class', source: worker },
		],
	});
	try {
		expect(await program.run('Probe')).toMatchObject({ ok: true, value: vLng(expected) });
	} finally {
		program.dispose();
	}
});
