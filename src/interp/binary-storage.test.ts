// Observed on desktop Excel 16.0.20625. For each case, insert the prelude and
// function in a blank standard module and run ProbeBinaryValues. The function
// returns ASCII hex so automation never has to marshal an odd-length BSTR.
import { expect, it } from 'vitest';
import { hostClass, vStr, type Value, type VbaObject } from '../runtime/index';
import { createInterpreter } from './program';

const prelude = `Option Explicit
Private Type SampleData
    Field As String * 3
End Type
Private Function HexBytes(ByVal value As String) As String
    Dim i As Long
    For i = 1 To LenB(value)
        HexBytes = HexBytes & Right$("0" & Hex$(AscB(MidB(value, i, 1))), 2)
    Next i
End Function
`;

async function run(source: string, globals: Record<string, VbaObject> = {}, args: Value[] = []) {
	const program = createInterpreter({
		modules: [{ name: 'ProbeModule', kind: 'standard', source }],
		globals,
	});
	try {
		const result = await program.run('ProbeBinaryValues', args);
		expect(result).toMatchObject({ ok: true });
		return result.value;
	} finally {
		program.dispose();
	}
}

const cases = [
	{
		name: 'preserves dictionary key and item bytes while hashing only complete characters',
		body: ` Dim d As Object, output As String, mode As Integer, k As Variant, ks As Variant
 Set d = CreateObject("Scripting.Dictionary")
 For mode = 0 To 2
  d.CompareMode = mode
  For Each k In Array(ChrB(65), "Z" & ChrB(0), "Z" & ChrB(255))
   d.Add k, k
   ks = d.Keys
   output = output & HexBytes(ks(0)) & "," & HexBytes(d(k)) & "," & d.HashVal(k) & ":"
   output = output & CInt(d.Exists("")) & CInt(d.Exists(Empty)) & CInt(d.Exists(ChrB(66))) & CInt(d.Exists("Z")) & CInt(d.Exists("Z" & ChrB(66))) & ";"
   d.RemoveAll
  Next k
 Next mode`,
		expected:
			'41,41,0:0-1000;5A0000,5A0000,90:00000;5A00FF,5A00FF,90:00000;' +
			'41,41,0:-1-1-100;5A0000,5A0000,122:000-1-1;5A00FF,5A00FF,122:000-1-1;' +
			'41,41,0:-1-1-100;5A0000,5A0000,122:000-1-1;5A00FF,5A00FF,122:000-1-1;',
	},
	{
		name: 'uses the newest matching key when looking up Empty',
		body: ` Dim d As Object, output As String
 Set d = CreateObject("Scripting.Dictionary")
 d.Add ChrB(1), "a"
 d.Add ChrB(2), "b"
 output = d(Empty)
 d.Add "", "t"
 output = output & d(Empty)
 d.Add 0, "z"
 output = output & d(Empty)
 d.Add ChrB(0), "c"
 output = output & d(Empty)
 d.Key(ChrB(1)) = ChrB(3)
 output = output & d(Empty)
 Dim i As Long
 For i=1 To 5
  output = output & d(Empty)
  d.Remove Empty
 Next i
 d.Add Empty, "q"
 output = output & d(ChrB(255)) & d.Count`,
		expected: 'btzcaacztbq1',
	},
	{
		name: 'assigns whole characters to fixed-length fields and bytes with MidB',
		body: ` Dim ticket As String * 3, labels(1) As String * 3, rec As SampleData
 Dim x As String, output As String
 x = "Z" & ChrB(255)
 ticket = x
 rec.Field = x
 labels(0) = x
 output = HexBytes(ticket) & "," & HexBytes(rec.Field) & "," & HexBytes(labels(0))
 MidB(rec.Field, 2, 3) = x
 output = output & "," & HexBytes(rec.Field)
 RSet ticket = x
 output = output & "," & HexBytes(ticket)`,
		expected: '5A0020002000,5A0020002000,5A0020002000,5A5A00FF2000,200020005A00',
	},
	{
		name: 'preserves the destination trailing byte in LSet and RSet',
		body: ` Dim x As String, dest As Variant, output As String
 For Each dest In Array(ChrB(222), "AB" & ChrB(222), "AB" & ChrB(0))
  x = dest
  LSet x = "Z" & ChrB(255)
  output = output & HexBytes(x) & ","
  x = dest
  RSet x = "Z" & ChrB(255)
  output = output & HexBytes(x) & ","
  RSet x = "WXYZ"
  output = output & HexBytes(x) & ";"
 Next dest`,
		expected: 'DE,DE,DE;5A002000DE,20005A00DE,57005800DE;5A00200000,20005A0000,5700580000;',
	},
];

it.each(cases)('$name', async ({ body, expected }) => {
	const source =
		prelude +
		`Public Function ProbeBinaryValues() As String
${body}
 ProbeBinaryValues = output
End Function`;
	expect(await run(source)).toEqual(vStr(expected));
});

it('round trips odd bytes through asynchronous calls, named arguments and default members', async () => {
	const seen: Value[] = [];
	const host = hostClass<{ saved: Value }>({
		name: 'BinaryHost',
		defaultMember: 'Data',
		members: {
			Data: {
				get: async (state) => state.saved,
				let: async (state, _args, value) => {
					seen.push(value);
					state.saved = value;
				},
			},
			Echo: {
				params: ['Payload'],
				required: 1,
				get: async (_state, args) => {
					seen.push(args[0]!);
					return args[0]!;
				},
			},
		},
	})({ saved: vStr('') });
	const source = `Option Explicit
Public Function ProbeBinaryValues(ByVal payload As String) As String
 Dim text As String
 Bridge.Data = Bridge.Echo(Payload:=payload)
 text = Bridge
 ProbeBinaryValues = Bridge.Echo(text)
End Function`;
	const input = { vt: 8, v: 'A\0B', tailByte: 0 } as const;
	expect(await run(source, { Bridge: { ...host, async: true } }, [input])).toEqual(input);
	expect(seen).toEqual([input, input, input]);
});
