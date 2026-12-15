import { expect, it } from 'vitest';
import { browserPlatform, MemoryFileSystem } from '../browser/index';
import { vStr, vArr, VbaArray, VT, encodeRecord } from '../runtime/index';
import { createInterpreter } from './program';

it('fills fixed and dynamic arrays in place, including ByRef targets', async () => {
	const files = new MemoryFileSystem();
	const p = createInterpreter({
		modules: [
			{
				name: 'Test',
				kind: 'standard',
				source: `Option Explicit
Private Sub Restore(ByRef x() As Byte)
 Get #1, 1, x
End Sub
Function Main() As String
 Dim a(1 To 2) As Byte, b(1 To 2) As Byte, c() As Integer, d() As Integer
 a(1)=2: a(2)=197
 ReDim c(-1 To 0)
 ReDim d(-1 To 0)
 c(-1)=-7: c(0)=42
 Open "table.bin" For Binary As #1
 Put #1, 1, a
 Put #1, 3, c
 Get #1, 1, b
 Main = CStr(b(1)) & ":" & CStr(b(2))
 b(2)=0
 Restore b
 Get #1, 3, d
 Main = Main & ":" & CStr(b(2)) & ":" & CStr(LBound(d)) & ":" & CStr(d(-1)) & ":" & CStr(d(0))
 Close #1
End Function`,
			},
		],
		session: { platform: browserPlatform({ files }) },
	});
	const result = await p.run('Main');
	expect(files.snapshot()['table.bin']).toEqual(Uint8Array.of(2, 197, 249, 255, 42, 0));
	expect(result).toMatchObject({ status: 'completed', value: vStr('2:197:197:-1:-7:42') });
});

it('stores a dynamic array descriptor only for Random records and array fields of a user type', async () => {
	const files = new MemoryFileSystem();
	const p = createInterpreter({
		modules: [
			{
				name: 'Demo',
				kind: 'standard',
				source: `Option Explicit
Type Row
 tag As Integer
 body() As Integer
End Type
Function Main() As String
 Dim a() As Integer, b() As Integer
 Dim rec As Row, copy As Row
 ReDim a(-2 To -1)
 a(-2)=42: a(-1)=43
 Open "random" For Random As #1 Len=14
 Put #1,1,a
 Get #1,1,b
 Close #1
 Main = CStr(LBound(b)) & ":" & CStr(b(-2))
 rec.tag=7
 rec.body=a
 Open "row" For Binary As #1
 Put #1,1,rec
 Get #1,1,copy
 Close #1
 Main=Main & ":" & CStr(copy.tag) & ":" & CStr(UBound(copy.body)) & ":" & CStr(copy.body(-1))
End Function`,
			},
		],
		session: { platform: browserPlatform({ files }) },
	});
	const result = await p.run('Main');
	expect(result).toMatchObject({ status: 'completed', value: vStr('-2:42:7:-1:43') });
	const descriptor = [1, 0, 2, 0, 0, 0, 254, 255, 255, 255];
	const items = [42, 0, 43, 0];
	expect(files.snapshot()['random']).toEqual(Uint8Array.of(...descriptor, ...items));
	expect(files.snapshot()['row']).toEqual(Uint8Array.of(7, 0, ...descriptor, ...items));
});

it('uses existing receiver dimensions for a top-level Binary array and preserves following data', async () => {
	const files = new MemoryFileSystem({
		files: { raw: Uint8Array.of(1, 0, 8, 0, 0, 0, 4, 0, 0, 0, 42, 0) },
	});
	const p = createInterpreter({
		modules: [
			{
				name: 'Reader',
				kind: 'standard',
				source: `Function Main() As String
 Dim a() As Integer
 ReDim a(3 To 4)
 Open "raw" For Binary As #1
 Get #1,1,a
 Main = CStr(LBound(a)) & ":" & CStr(UBound(a)) & ":" & CStr(a(3)) & ":" & CStr(a(4)) & ":" & Seek(1)
 Close #1
End Function`,
			},
		],
		session: { platform: browserPlatform({ files }) },
	});
	expect((await p.run('Main')).value).toEqual(vStr('3:4:1:8:5'));
});

it('keeps fixed-width elements distinct from fixed array bounds', async () => {
	const files = new MemoryFileSystem();
	const p = createInterpreter({
		modules: [
			{
				name: 'Fields',
				kind: 'standard',
				source: `Function Main() As String
 Dim a(0 To 1) As String * 3, b(0 To 1) As String * 3
 a(0)="AB": a(1)="C"
 Open "fields" For Binary As #1
 Put #1,1,a
 Get #1,1,b
 Close #1
 Main = b(0) & "|" & b(1)
End Function`,
			},
		],
		session: { platform: browserPlatform({ files }) },
	});
	expect((await p.run('Main')).value).toEqual(vStr('AB |C  '));
	expect(files.readText('fields')).toBe('AB C  ');
});

// Microsoft Put/Get references, dynamic Integer(1 To 5,1 To 10).
// The 18-byte descriptor belongs to Random records, not raw Binary arrays.
it('distinguishes the documented 118-byte Random example from its 100-byte Binary data', () => {
	const array = vArr(
		new VbaArray(VT.Integer, [
			{ lo: 1, hi: 5 },
			{ lo: 1, hi: 10 },
		]),
	);
	const random = encodeRecord(array, { variant: false }, false);
	expect(random.length).toBe(118);
	expect(random.slice(0, 18)).toEqual(
		Uint8Array.of(2, 0, 5, 0, 0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 1, 0, 0, 0),
	);
	expect(encodeRecord(array, { variant: false }, true)).toEqual(new Uint8Array(100));
});

it('bounds incoming Random array descriptors before consuming the dimensions', async () => {
	const files = new MemoryFileSystem({ files: { row: Uint8Array.of(255, 127) } });
	const p = createInterpreter({
		modules: [
			{
				name: 'Bounds',
				kind: 'standard',
				source: `Sub Main()
 Dim arr() As Long
 Open "row" For Random As #1 Len=32
 Get #1,1,arr
 Close #1
End Sub`,
			},
		],
		session: { platform: browserPlatform({ files }) },
	});
	expect(await p.run('Main')).toMatchObject({ status: 'runtime', error: { number: 9 } });
});
