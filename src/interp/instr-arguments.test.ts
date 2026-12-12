import { expect, it } from 'vitest';
import { createInterpreter } from './program';

function evaluate(expression: string, option = '') {
	return createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `${option}Function Main() As Variant\r\nMain = ${expression}\r\nEnd Function`,
			},
		],
	}).run('Main');
}

// Observed in Excel 16.0; these are the character InStr rules, not InStrB.
it.each([
	['InStr(CVErr(2042), "Error")', 13],
	['InStr("Error 2042", CVErr(2042))', 13],
	['InStr(0, CVErr(2042), "x")', 13],
	['InStr(1, CVErr(2042), "x", -1)', 13],
	['InStr("bad", Null, "x", -2)', 13],
	['InStr(Null, "x", "x", "bad")', 94],
	['InStr("bad", "x", "x", Null)', 13],
	['InStr(1, Null, "x", "bad")', 13],
	['InStr(1, Null, "x", Null)', 94],
	['InStr(0, "a", "a", 1)', 5],
	['InStr(1, "x", "x", 2)', 5],
	['InStr(1, "x", "x", -1)', 5],
	['InStr(3, "x", "x", -1)', 5],
])('uses Excel InStr error precedence for %s', async (expression, number) => {
	expect(await evaluate(expression)).toMatchObject({ ok: false, error: { number } });
});

it.each([
	['InStr(Null, CVErr(2042))', { vt: 1 }],
	['InStr(CVErr(2042), Null)', { vt: 1 }],
	['InStr(1, Null, "x", -1)', { vt: 1 }],
	['InStr(1, "x", Null, 2)', { vt: 1 }],
	['InStr(0, "a", "", -1)', { vt: 3, v: 0 }],
	['InStr(1, "", "a", -1)', { vt: 3, v: 0 }],
	['InStr(-2, "x", "")', { vt: 3, v: -2 }],
	['InStr(3, "x", "")', { vt: 3, v: 3 }],
	['InStr(1, "", "", 2)', { vt: 3, v: 0 }],
	['InStr(1, "x", "", 2)', { vt: 3, v: 1 }],
])('returns the Excel InStr value for %s', async (expression, value) => {
	expect(await evaluate(expression)).toMatchObject({ ok: true, value });
});

it('uses Option Compare only when Compare is omitted', async () => {
	const option = 'Option Compare Text\r\n';
	expect(await evaluate('InStr(2, "aa", "A")', option)).toMatchObject({
		ok: true,
		value: { vt: 3, v: 2 },
	});
	expect(await evaluate('InStr(2, "aa", "A", -1)', option)).toMatchObject({
		ok: false,
		error: { number: 5 },
	});
});
