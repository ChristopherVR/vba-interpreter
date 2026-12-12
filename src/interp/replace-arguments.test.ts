import { expect, it } from 'vitest';
import { createInterpreter } from '../index';

// Captured in desktop Excel 16, including combinations of otherwise independent errors.
it.each([
	['Replace("aba","a","X")', 'String|XbX'],
	['Replace("aba","a","X",2)', 'String|bX'],
	['Replace("aba","a","X",1,0)', 'String|aba'],
	['Replace("", "a", "X")', 'String|'],
	['Replace(Null,"a","x")', 'ERR:94'],
	['Replace("aba",Null,"x")', 'ERR:94'],
	['Replace("aba","a",Null)', 'ERR:94'],
	['Replace(CVErr(2001),"a","x")', 'ERR:13'],
	['Replace("aba",CVErr(2001),"x")', 'ERR:13'],
	['Replace("aba","a",CVErr(2001))', 'ERR:13'],
	['Replace(Null,CVErr(2001),"x")', 'ERR:13'],
	['Replace(CVErr(2001),Null,"x")', 'ERR:94'],
	['Replace(Null,"a",CVErr(2001))', 'ERR:13'],
	['Replace("aba",Null,CVErr(2001))', 'ERR:13'],
	['Replace(Null,"a","x",0)', 'ERR:94'],
	['Replace(Null,"a","x",CVErr(2001))', 'ERR:13'],
	['Replace(Null,"a","x",1,0)', 'ERR:94'],
	['Replace(Null,"a","x",1,-2)', 'ERR:94'],
	['Replace(Null,"a","x",1,CVErr(2001))', 'ERR:13'],
	['Replace(Null,"a","x",1,-1,-2)', 'ERR:94'],
	['Replace(Null,"a","x",1,-1,CVErr(2001))', 'ERR:13'],
	['Replace("aba",Null,"x",0)', 'ERR:94'],
	['Replace("aba","a",Null,0)', 'ERR:94'],
	['Replace("aba",Null,"x",1,-2)', 'ERR:94'],
	['Replace("aba","a",Null,1,-2)', 'ERR:94'],
	['Replace("",Null,Null)', 'ERR:94'],
	['Replace("", "a", Null, 1, 0)', 'ERR:94'],
	['Replace("aba",Null,"x",20)', 'ERR:94'],
	['Replace("aba","",Null,20)', 'ERR:94'],
	['Replace("aba","a","x",0,CVErr(2001),Null)', 'ERR:94'],
	['Replace("aba","a","x",Null,2147483648#)', 'ERR:6'],
	['Replace("aba","a","x",2147483648#,Null)', 'ERR:94'],
	['Replace("abc","", "x", 2, -1, -2)', 'ERR:5'],
	['Replace("", "x", "z",1,-1,-2)', 'ERR:5'],
	['Replace("abc","y", "x", 8, -1, -2)', 'ERR:5'],
	['Replace("abc","y", "x", 1, -1, -1)', 'ERR:5'],
])('matches native Replace argument handling for %s', async (expression, expected) => {
	const source = `Public Function Main() As String
    On Error GoTo BadValue
    Main = "String|" & ${expression}
    Exit Function
BadValue:
    Main = "ERR:" & CStr(Err.Number)
End Function`;
	const outcome = await createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source }],
	}).run('Main');
	expect(outcome).toMatchObject({ ok: true, value: { vt: 8, v: expected } });
});
