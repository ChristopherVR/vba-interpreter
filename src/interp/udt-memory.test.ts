import { expect, it } from 'vitest';
import { createInterpreter } from './program';

const run = (source: string, maxIterations?: number) =>
	createInterpreter({
		modules: [{ name: 'Layout', kind: 'standard', source }],
		...(maxIterations === undefined ? {} : { limits: { maxIterations } }),
	}).run('Main');

const padded = `Option Explicit
Private Type BytesOnly
    FirstByte As Byte
    EndByte As Byte
End Type
Private Type TextFirst
    Tag As Byte
    Text As String * 3
    EndByte As Byte
End Type
Private Type DoubleFirst
    Tag As Byte
    Num As Double
    EndByte As Byte
End Type
Private Type Nested
    Tag As Byte
    Inner As DoubleFirst
    EndByte As Byte
End Type
Private Type InlineArray
    Tag As Byte
    Rows(0 To 2) As Integer
    EndByte As Byte
End Type
Private Type DynamicFields
    Tag As Byte
    Text As String
    Boxed As Variant
    EndByte As Byte
End Type
Public Function Main() As String
    Dim aa As BytesOnly, bb As TextFirst, cc As DoubleFirst, dd As Nested, ee As InlineArray, ff As DynamicFields
    Main = CStr(LenB(aa)) & "," & LenB(bb) & "," & LenB(cc) & "," & LenB(dd) & "," & LenB(ee) & "," & LenB(ff)
End Function`;

const dynamic = `Option Explicit
Private Type StrOnly
    Value As String
End Type
Private Type VarOnly
    Value As Variant
End Type
Private Type DynArray
    Value() As Long
End Type
Private Type Once
    Value As String * 1
End Type
Private Type Many
    Prefix As Byte
    Value(0 To 2) As Once
    Suffix As Byte
End Type
Public Function Main() As String
    Dim aa As StrOnly, bb As VarOnly, cc As DynArray, dd As Many
    aa.Value = "nonempty"
    bb.Value = "nonempty"
    ReDim cc.Value(1 To 10)
    Main = CStr(LenB(aa)) & "," & LenB(bb) & "," & LenB(cc) & "," & LenB(dd)
End Function`;

it('measures the padded storage of records and nested fixed arrays as Windows Excel does', async () => {
	expect(await run(padded)).toMatchObject({ ok: true, value: { vt: 8, v: '2,8,24,40,10,48' } });
	expect(await run(dynamic)).toMatchObject({ ok: true, value: { vt: 8, v: '8,24,8,8' } });
});

it('bounds field traversal', async () => {
	expect(await run(padded, 1)).toMatchObject({ ok: false, error: { number: 7 } });
});
