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

// These results are captured from Excel 16. The cases deliberately combine invalid operands
// to distinguish coercion in argument order from validation of already-coerced values.
it.each([
	['InStrRev("abc","b")', 2],
	['InStrRev(Null,"b")', 'ERROR:94'],
	['InStrRev("abc",Null)', 'ERROR:94'],
	['InStrRev(Null,Null)', 'ERROR:94'],
	['InStrRev(Null,"b",0)', 'ERROR:94'],
	['InStrRev(Null,"b",CVErr(2001))', 'ERROR:13'],
	['InStrRev("abc",Null,CVErr(2001))', 'ERROR:13'],
	['InStrRev(Null,"b",-1,CVErr(2001))', 'ERROR:13'],
	['InStrRev(CVErr(2001),Null)', 'ERROR:94'],
	['InStrRev(Null,CVErr(2001))', 'ERROR:13'],
	['InStrRev(Null,"b",-1,7)', 'ERROR:94'],
	['InStrRev("abc","b",0,7)', 'ERROR:5'],
	['InStrRev(CVErr(2001),"b",0)', 'ERROR:13'],
	['InStrRev(CVErr(2001),"b",-1,7)', 'ERROR:13'],
	['InStrRev("abc","b",2147483648#)', 'ERROR:6'],
	['InStrRev("abc","b",1,2147483648#)', 'ERROR:6'],
	['InStrRev("",Null)', 'ERROR:94'],
])('matches native InStrRev coercion for %s', async (expression, expected) => {
	const source = `Public Function Main() As Variant
    On Error GoTo BadValue
    Main = ${expression}
    Exit Function
BadValue:
    Main = "ERROR:" & CStr(Err.Number)
End Function`;
	const outcome = await createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source }],
	}).run('Main');
	expect(outcome).toMatchObject({
		ok: true,
		value: { vt: typeof expected === 'number' ? 3 : 8, v: expected },
	});
});
