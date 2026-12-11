import { expect, it } from 'vitest';
import { createInterpreter } from '../index';

// Excel 16.0 coerces Compare first, but defers validating its numeric mode until
// after string coercion and Null propagation. Explicit -1 is not omission.
it.each([
	['Text', '0'],
	['Binary', '1'],
])('matches StrComp Compare and operand precedence in Option Compare %s', async (mode, omitted) => {
	const source = `Option Compare ${mode}
Public Function Main() As String
    Dim a As Variant, b As Variant, comparison As Variant
    a = "abc": b = "ABC": comparison = -1
    Main = CStr(StrComp(a, b)) & "|" & CompareWith(a, b, comparison) & "|" & CompareWith(a, b, 0) & "|" & CompareWith(a, b, 1)
    Main = Main & "|" & CompareWith(Null, b, comparison) & "|" & CompareWith(a, Null, comparison) & "|" & CompareWith(Null, b, 2)
    Main = Main & "|" & CompareWith(Null, b, Null) & "|" & CompareWith(Null, b, 1E+20) & "|" & CompareWith(Null, b, "wrong")
    Main = Main & "|" & CompareWith(Null, Array(1), -2) & "|" & CompareWith(Array(1), Null, -2) & "|" & CompareWith(Array(1), b, Null)
    Main = Main & "|" & CompareWith(a, b, "1") & "|" & CompareWith(a, b, Empty)
End Function

Private Function CompareWith(ByVal a As Variant, ByVal b As Variant, ByVal comparison As Variant) As String
    On Error GoTo BadValue
    Dim result As Variant
    result = StrComp(a, b, comparison)
    If IsNull(result) Then
        CompareWith = "NULL"
    Else
        CompareWith = CStr(result)
    End If
    Exit Function
BadValue:
    CompareWith = "ERROR:" & CStr(Err.Number)
End Function`;
	const outcome = await createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source }],
	}).run('Main');
	expect(outcome).toMatchObject({
		ok: true,
		value: {
			vt: 8,
			v: `${omitted}|ERROR:5|1|0|NULL|NULL|NULL|ERROR:94|ERROR:6|ERROR:13|ERROR:13|ERROR:13|ERROR:94|0|1`,
		},
	});
});
