import { expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { JA_JP } from '../runtime/index';
import { createInterpreter } from './program';

const seed = 'Aあｶﾞ漢字B';
const bytes = [65, 0x82, 0xa0, 0xb6, 0xde, 0x8a, 0xbf, 0x8e, 0x9a, 66];

function runFixture(source: string, maxStringLength?: number) {
	const files = new MemoryFileSystem({ ansiCodePage: 932, files: { 'seed.txt': seed + '\r\n' } });
	const output: string[] = [];
	const p = createInterpreter({
		modules: [{ name: 'Sample', kind: 'standard', source }],
		limits: maxStringLength === undefined ? {} : { maxStringLength },
		session: {
			platform: browserPlatform({ files }),
			locale: JA_JP,
			debug: { print: (line) => output.push(line) },
		},
	});
	return { files, output, p };
}

it('reads by characters, reports positions by bytes and preserves a failed Input position', async () => {
	const { files, output, p } = runFixture(`Option Explicit
Sub Main()
 Dim rest As String, first As String, n As Long
 Open "seed.txt" For Input As #1
 Debug.Print CStr(LOF(1))
 first = Input(2, #1)
 Debug.Print first & "|" & CStr(Seek(1))
 On Error Resume Next
 rest = Input(8, #1)
 n=Err.Number
 On Error GoTo 0
 Debug.Print CStr(n) & "|" & CStr(Seek(1))
 Line Input #1, rest
 Close #1
 Open "out.txt" For Output As #1
 Print #1, first & rest
 Write #1, first, rest
 Close #1
 Open "out.txt" For Input As #1
 Line Input #1, rest
 Debug.Print rest
 Input #1, first, rest
 Debug.Print first & "|" & rest
 Close #1
End Sub`);
	expect(await p.run('Main')).toMatchObject({ status: 'completed' });
	expect(output).toEqual(['12', 'Aあ|4', '62|4', seed, 'Aあ|ｶﾞ漢字B']);
	expect(files.snapshot()['seed.txt']).toEqual(Uint8Array.of(...bytes, 13, 10));
	expect(files.readText('out.txt')).toBe(seed + '\r\n"Aあ","ｶﾞ漢字B"\r\n');
});

it('preserves byte field boundaries in Random records and raw Binary transfers', async () => {
	const { files, output, p } = runFixture(`Option Explicit
Type Row
 code As String * 4
 body As String
 nextValue As Integer
End Type
Sub Main()
 Dim rec As Row, copy As Row, raw As String
 rec.code = "漢字"
 rec.body = "Aあ"
 rec.nextValue=42
 Open "data.bin" For Random As #1 Len=12
 Put #1, 1, rec
 Get #1, 1, copy
 Close #1
 Debug.Print copy.code & "|" & copy.body & "|" & CStr(copy.nextValue)
 raw = "${seed}"
 Open "raw.bin" For Binary As #1
 Put #1, 1, raw
 raw = Space(LOF(1))
 Get #1, 1, raw
 Debug.Print raw & "|" & CStr(Seek(1))
 Close #1
End Sub`);
	expect(await p.run('Main')).toMatchObject({ status: 'completed' });
	expect(output).toEqual(['漢字  |Aあ|42', seed + '|11']);
	expect(files.snapshot()['data.bin']).toEqual(
		Uint8Array.of(0x8a, 0xbf, 0x8e, 0x9a, 3, 0, 65, 0x82, 0xa0, 42, 0),
	);
	expect(files.snapshot()['raw.bin']).toEqual(Uint8Array.of(...bytes));
});

it('uses CP932 in ANSI TextStreams and leaves Unicode data intact', async () => {
	const { files, output, p } = runFixture(`Sub Main()
 Dim fs As Object, st As Object
 Set fs=CreateObject("Scripting.FileSystemObject")
 Set st=fs.CreateTextFile("ansi.txt", True, False)
 st.Write "${seed}"
 st.Close
 Set st=fs.OpenTextFile("ansi.txt", 1, False, 0)
 Debug.Print st.Read(2)
 Debug.Print st.ReadAll
 st.Close
 Set st=fs.CreateTextFile("wide.txt", True, True)
 st.Write "${seed}"
 st.Close
End Sub`);
	expect(await p.run('Main')).toMatchObject({ status: 'completed' });
	expect(output).toEqual(['Aあ', 'ｶﾞ漢字B']);
	expect(files.snapshot()['ansi.txt']).toEqual(Uint8Array.of(...bytes));
	expect(files.snapshot()['wide.txt']).toEqual(
		new Uint8Array(Buffer.from('\ufeff' + seed, 'utf16le')),
	);
});

it('still requires an explicit file platform', async () => {
	const p = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source: 'Sub Main()\n Open "x" For Input As #1\nEnd Sub' },
		],
		session: { locale: JA_JP },
	});
	expect(await p.run('Main')).toMatchObject({ status: 'runtime', error: { number: 445 } });
});

it('rejects a decoded line exceeding the active character limit', async () => {
	const { p } = runFixture(
		`Sub Main()
 Dim lineText As String
 Open "out" For Output As #1
 Print #1, "ああ";
 Print #1, "ああ";
 Close #1
 Open "out" For Input As #1
 Line Input #1, lineText
End Sub`,
		3,
	);
	expect(await p.run('Main')).toMatchObject({ status: 'runtime', error: { number: 14 } });
});
