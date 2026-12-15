import { expect, it } from 'vitest';
import { browserPlatform, MemoryFileSystem } from '../browser/index';
import { vStr } from '../runtime/index';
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
	expect(result).toMatchObject({ status: 'completed', value: vStr('2:197:197:-1:-7:42') });
});
