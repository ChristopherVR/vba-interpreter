import { expect, it } from 'vitest';
import { createInterpreter } from './program';

const recordSize = (width: string) =>
	createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Option Explicit
Private Const Width As Long = 5
Private Type Record
    Values(1 To 2, 1 To 3) As String * ${width}
End Type
Function Main() As Long
    Dim item As Record
    Main = Len(item)
End Function`,
			},
		],
	}).run('Main');

it.each(['Width', '(Width + 0)'])(
	'uses the same record size for a fixed array string width of %s as for a literal',
	async (width) => {
		const literal = await recordSize('5');
		expect(literal).toMatchObject({ ok: true, value: { vt: 3 } });
		expect(await recordSize(width)).toMatchObject(literal);
	},
);
