import { expect, it } from 'vitest';
import { createInterpreter } from '../index';
import { VT } from '../runtime/value';

// Desktop Excel 16.0: coercion precedes array validation, while checking the
// Compare mode itself needs at least one nonempty input and a nonempty match.
it.each([
	['Filter(Array("a"),"a",CVErr(2001),Null)', 94],
	['Filter(Array("a"),"a",Null,CVErr(2001))', 13],
	['Filter(Array("a"),"a",Null,2147483648#)', 6],
	['Filter(123,"a",Null)', 94],
	['Filter(123,Null)', 94],
	['Filter(123,"a",True,-1)', 13],
	['Filter(Array("a"),Null,CVErr(2001))', 13],
	['Filter(Array("a"),CVErr(2001),Null)', 94],
	['Filter(Array("a"),CVErr(2001))', 13],
	['Filter(Array("a",Null),"a",True,-1)', 94],
	['Filter(Array("a",CVErr(2001)),"a",True,-1)', 13],
	['Filter(Array(Null,CVErr(2001)),"a")', 94],
	['Filter(Array(CVErr(2001),Null),"a")', 13],
	['Filter(Array("a",Null),"",True,-1)', 94],
	['Filter(Array("a","A"),"a",True,-1)', 5],
	['Filter(Array("a","A"),"a",True,-2)', 5],
	['Filter(Array("a","A"),"a",True,2)', 5],
])('raises native Filter error for %s', async (expression, error) => {
	const result = await createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Public Function Main() As Long
    On Error GoTo Failed
    Dim result As Variant
    result = ${expression}
    Exit Function
Failed:
    Main = Err.Number
End Function`,
			},
		],
	}).run('Main');
	expect(result).toMatchObject({ ok: true, value: { vt: VT.Long, v: error } });
});

it.each([
	['Binary', 'Filter(Array("a","A","b"),"a")', ['a']],
	['Text', 'Filter(Array("a","A","b"),"a")', ['a', 'A']],
	['Text', 'Filter(Array("a","A","b"),"a",,0)', ['a']],
	['Binary', 'Filter(Array("a","A","b"),"a",,1)', ['a', 'A']],
	['Binary', 'Filter(Array(123,7),"2")', ['123']],
	['Binary', 'Filter(Split(""),"a",True,-1)', []],
	['Binary', 'Filter(Split(""),"a",True,7)', []],
	['Binary', 'Filter(Array("a"),"",True,7)', ['a']],
	['Binary', 'Filter(Array("a"),"",True,-1)', ['a']],
	['Binary', 'Filter(Array("a",""),"",False,-1)', []],
	['Binary', 'Filter(Array(""),"a",True,-1)', []],
	['Binary', 'Filter(Array(""),"a",False,-1)', ['']],
] as const)(
	'returns native Filter results in Option Compare %s: %s',
	async (mode, expression, items) => {
		const result = await createInterpreter({
			modules: [
				{
					name: 'Module1',
					kind: 'standard',
					source: `Option Compare ${mode}
Public Function Main() As Variant
    Main = ${expression}
End Function`,
				},
			],
		}).run('Main');
		expect(result).toMatchObject({
			ok: true,
			value: {
				vt: VT.Array,
				v: {
					bounds: [{ lo: 0, hi: items.length - 1 }],
					data: items.map((v) => ({ vt: VT.String, v })),
				},
			},
		});
	},
);
