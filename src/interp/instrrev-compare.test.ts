import { expect, it } from 'vitest';
import { createInterpreter } from '../index';

// Excel 16.0: omitted Compare follows the module, but explicit numeric -1 raises error 5.
it.each([
	['Text', '5|ERROR:5|1|5|3|3|ERROR:94'],
	['Binary', '1|ERROR:5|1|5|1|3|ERROR:94'],
])(
	'distinguishes omitted and negative InStrRev Compare in Option Compare %s',
	async (mode, expected) => {
		const source = `Option Compare ${mode}
Public Function Main() As String
    Dim hay As String, needle As String, compare As Variant
    hay = "AbaBa": needle = "A": compare = -1
    Main = CStr(InStrRev(hay, needle)) & "|" & ReverseWith(hay, needle, compare) & "|" & ReverseWith(hay, needle, 0) & "|" & ReverseWith(hay, needle, 1) & "|" & CStr(InStrRev(hay, needle, 3)) & "|" & CStr(InStrRev(hay, needle, 3, 1)) & "|" & ReverseWith(hay, needle, Null)
End Function

Private Function ReverseWith(ByVal hay As String, ByVal needle As String, ByVal compare As Variant) As String
    On Error GoTo BadValue
    ReverseWith = CStr(InStrRev(hay, needle, -1, compare))
    Exit Function
BadValue:
    ReverseWith = "ERROR:" & CStr(Err.Number)
End Function`;
		const outcome = await createInterpreter({
			modules: [{ name: 'Module1', kind: 'standard', source }],
		}).run('Main');
		expect(outcome).toMatchObject({ ok: true, value: { vt: 8, v: expected } });
	},
);
