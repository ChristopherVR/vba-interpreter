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

it('pads and truncates fixed-length array elements for direct and ByRef assignment', async () => {
	const result = await createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Option Explicit
Private Const Width As Long = 5
Private Type Sample
    Codes(1 To 2, 1 To 2) As String * Width
End Type
Sub PutCode(ByRef target As String)
    target = 14
End Sub
Function Main() As String
    Dim item As Sample
    Dim duplicate As Sample
    Dim labels(0 To 2) As String * 3
    Dim normal(0 To 0) As String
    item.Codes(1, 1) = "ab"
    item.Codes(2, 1) = "1234567"
    PutCode item.Codes(1, 2)
    duplicate = item
    duplicate.Codes(2, 1) = "Q"
    labels(0) = "A"
    labels(1) = "BCDE"
    normal(0) = "BCDE"
    Main = "[" & item.Codes(1, 1) & "][" & item.Codes(2, 1) & "][" & item.Codes(1, 2) & "][" & duplicate.Codes(2, 1) & "][" & labels(0) & "][" & labels(1) & "][" & normal(0) & "]"
End Function`,
			},
		],
	}).run('Main');
	expect(result).toMatchObject({
		ok: true,
		value: { vt: 8, v: '[ab   ][12345][14   ][Q    ][A  ][BCD][BCDE]' },
	});
});

const recordSource = `Option Explicit
Private Type FirstRecord
    Field As String * 3
End Type
Private Type SecondRecord
    Field As String * 3
End Type
Function Main() As String
    Dim a As FirstRecord, b As SecondRecord, boxed As Variant
    a.Field = "OLD"
    b.Field = "NEW"
`;

it.each([
	['RSet a = b', { status: 'compile' }],
	['boxed = a: RSet boxed = b', { status: 'compile' }],
	['LSet a = b: Main = a.Field', { ok: true, value: { vt: 8, v: 'NEW' } }],
	['RSet a.Field = "X": Main = a.Field', { ok: true, value: { vt: 8, v: '  X' } }],
] as const)('distinguishes record copies from right alignment: %s', async (statement, expected) => {
	const source = recordSource + statement + '\nEnd Function';
	const p = createInterpreter({ modules: [{ name: 'Records', kind: 'standard', source }] });
	try {
		expect(await p.run('Main')).toMatchObject(expected);
	} finally {
		p.dispose();
	}
});

it('copies a record of the same type with LSet, references included', async () => {
	const source = `
Private Type Entry
    Title As String
    Tags() As String
    Extra As Variant
End Type
Private Type Other
    Title As String
End Type
Function Main() As String
    Dim a As Entry, b As Entry, c As Other
    b.Title = "one": b.Extra = Array(1, 2)
    ReDim b.Tags(1): b.Tags(1) = "x"
    LSet a = b
    b.Tags(1) = "y": b.Title = "two"
    Main = a.Title & a.Tags(1) & a.Extra(1)
    On Error Resume Next
    LSet c = b
    Main = Main & Err.Number
End Function`;
	const p = createInterpreter({ modules: [{ name: 'Records', kind: 'standard', source }] });
	try {
		expect(await p.run('Main')).toMatchObject({ value: { vt: 8, v: 'onex2445' } });
	} finally {
		p.dispose();
	}
});
