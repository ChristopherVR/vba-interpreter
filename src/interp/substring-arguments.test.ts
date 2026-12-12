import { expect, it } from 'vitest';
import { createInterpreter } from './program';

function evaluate(expression: string) {
	return createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Function Main() As Variant\r\nMain = ${expression}\r\nEnd Function`,
			},
		],
	}).run('Main');
}

// Observed in desktop Excel 16.0 with capture-excel.ps1.
it.each([
	['Left(Null, "bad")', 13],
	['Left$(Null, "bad")', 13],
	['Left(Null, CVErr(2042))', 13],
	['Right(CVErr(2042), Null)', 94],
	['Right$(Null, -1)', 94],
	['Mid("x", 0, Null)', 94],
	['Mid(Null, Null, Null)', 94],
	['Mid(CVErr(2042), Null, Null)', 94],
	['Mid("x", "bad", Null)', 13],
	['Mid(CVErr(2042), 0, 0)', 13],
	['Mid("abc", 2, -1)', 5],
	['Mid("abc", 999, -1)', 5],
])('reports Excel error precedence for %s', async (expression, number) => {
	expect(await evaluate(expression)).toMatchObject({ ok: false, error: { number } });
});

it.each([
	['Right(Null, -1)', { vt: 1 }],
	['Mid(Null, 0, "bad")', { vt: 1 }],
	['Mid(Null, 2, -1)', { vt: 1 }],
	['Mid("abc", 2, Empty)', { vt: 8, v: '' }],
	['Mid("abc", 2)', { vt: 8, v: 'bc' }],
	['Mid("abc", 2, 1.5)', { vt: 8, v: 'bc' }],
	['Right("abc", 1.5)', { vt: 8, v: 'bc' }],
])('returns the Excel value for %s', async (expression, value) => {
	expect(await evaluate(expression)).toMatchObject({ ok: true, value });
});
