import { expect, it } from 'vitest';
import { createInterpreter } from '../index';
import { VT } from '../runtime/value';

// Observed through documented COM automation against desktop Excel 16.0.
it.each([
	['Join(Array("a","b"))', 'a b'],
	['Join(Array("a","b"),Empty)', 'ab'],
	['Join(Array("a","b"),Null)', 94],
	['Join(Array("a","b"),CVErr(5))', 13],
	['Join(1,Null)', 13],
	['Join(1,CVErr(5))', 13],
	['Join(1,Array(1))', 13],
	['Join(Array(Empty,True,2),",")', ',True,2'],
	['Join(Array(Null,"x"),",")', 94],
	['Join(Array(CVErr(5),"x"),",")', 13],
	['Join(Array(Array("a"),"x"),",")', 13],
	['Join(Array(),"|")', ''],
	['Join(Array(),Null)', ''],
	['Join(Array(),CVErr(5))', ''],
	['Join(Array(Null),CVErr(5))', 13],
	['Join(Array(CVErr(5)),Null)', 94],
	['Join(Array("a","b"),42)', 'a42b'],
	['Join(Array("a","b"),False)', 'aFalseb'],
	['Join(Array(1,False,"x"),"")', '1Falsex'],
	['Join(Array("a","b"),Array(1))', 13],
	['Join(Array("x"),Null)', 94],
	['Join(Array("x"),CVErr(5))', 13],
	['Join(Array(),Array(1))', ''],
	['Join(Array(Null),Array(1))', 13],
	['Join(Array(CVErr(5),Null),",")', 13],
	['Join(Array(Null,CVErr(5)),",")', 94],
	['Join(Array("x",Null),CVErr(5))', 13],
	['Join(Array("x",CVErr(5)),Null)', 94],
	['Join(Array("x",Empty),Empty)', 'x'],
] as const)('matches native Join coercion for %s', async (expression, expected) => {
	const result = await createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Public Function Main() As Variant
    On Error GoTo Failed
    Main = ${expression}
    Exit Function
Failed:
    Main = CLng(Err.Number)
End Function`,
			},
		],
	}).run('Main');

	expect(result).toMatchObject({
		ok: true,
		value: { vt: typeof expected === 'string' ? VT.String : VT.Long, v: expected },
	});
});
