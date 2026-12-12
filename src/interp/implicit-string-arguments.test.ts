import { expect, it } from 'vitest';
import { createInterpreter } from './program';

function evaluate(expression: string) {
	const body = expression.startsWith('!')
		? expression.slice(1).replace(': v = ', ': Main = ')
		: `Main = ${expression}`;
	return createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Function Main() As Variant\r\n${body}\r\nEnd Function`,
			},
		],
	}).run('Main');
}

// Excel 16.0 rejects Variant/Error in implicit text arguments, unlike an explicit CStr.
it.each([
	'Len(CVErr(2042))',
	'LenB(CVErr(2042))',
	'LCase(CVErr(2042))',
	'LCase$(CVErr(2042))',
	'UCase(CVErr(2042))',
	'UCase$(CVErr(2042))',
	'Trim(CVErr(2042))',
	'Trim$(CVErr(2042))',
	'LTrim(CVErr(2042))',
	'RTrim(CVErr(2042))',
	'StrReverse(CVErr(2042))',
	'Asc(CVErr(2042))',
	'AscB(CVErr(2042))',
	'AscW(CVErr(2042))',
	'LeftB(CVErr(2042),2)',
	'RightB(CVErr(2042),2)',
	'MidB(CVErr(2042),1,2)',
	'LeftB$(CVErr(2042),2)',
	'MidB$(CVErr(2042),1,2)',
	'!Dim s As String: s = "abc": Mid$(s, 1) = CVErr(2042): v = s',
	'!Dim s As String: s = "abc": MidB$(s, 1) = CVErr(2042): v = s',
])('raises error 13 for %s', async (expression) => {
	expect(await evaluate(expression)).toMatchObject({ ok: false, error: { number: 13 } });
});

it.each([
	['Len(Empty)', { vt: 3, v: 0 }],
	['LenB(Empty)', { vt: 3, v: 0 }],
	['Len(Null)', { vt: 1 }],
	['LenB(Null)', { vt: 1 }],
	['CStr(CVErr(2042))', { vt: 8, v: 'Error 2042' }],
	['Trim(" x " & ChrW(10))', { vt: 8, v: 'x \n' }],
	['RTrim("a " & ChrW(13) & ChrW(10))', { vt: 8, v: 'a \r\n' }],
	['AscW(LCase(ChrW(304)))', { vt: 2, v: 304 }],
	['AscW(UCase(ChrW(305)))', { vt: 2, v: 305 }],
	['AscW(UCase(ChrW(223)))', { vt: 2, v: 223 }],
])('still returns the Excel value for %s', async (expression, value) => {
	expect(await evaluate(expression)).toMatchObject({ ok: true, value });
});
