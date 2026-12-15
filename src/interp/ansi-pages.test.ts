import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { makeLocale, vStr, type AnsiCodePage } from '../runtime/index';
import { createInterpreter } from './program';

function fixture(ansiCodePage: AnsiCodePage, text: string, source: string) {
	const files = new MemoryFileSystem({ ansiCodePage, files: { 'seed.txt': text + '\r\n' } });
	const output: string[] = [];
	const p = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: {
			locale: makeLocale({ ansiCodePage }),
			platform: browserPlatform({ files }),
			debug: { print: (line) => output.push(line) },
		},
	});
	return { files, output, p };
}

describe.each([
	{ cp: 1250, text: 'Łódź', bytes: [0xa3, 0xf3, 0x64, 0x9f] },
	{ cp: 1251, text: 'Тест', bytes: [0xd2, 0xe5, 0xf1, 0xf2] },
	{ cp: 1252, text: '€uro', bytes: [0x80, 0x75, 0x72, 0x6f] },
] as const)('session ANSI page $cp', ({ cp, text, bytes }) => {
	it('uses the same mapping in StrConv and all the sequential file operations', async () => {
		const { p, files, output } = fixture(
			cp,
			text,
			`Option Explicit
Sub Main()
 Dim a As String, b As String
 Dim payload() As Byte
 Open "seed.txt" For Input As #1
 Line Input #1, a
 Close #1
 payload = StrConv(a, vbFromUnicode)
 b = StrConv(payload, vbUnicode)
 Open "out.txt" For Output As #1
 Print #1, b
 Write #1, a
 Close #1
 Open "out.txt" For Input As #1
 Debug.Print Input(4, #1)
 Line Input #1, a
 Input #1, a
 Debug.Print a
 Close #1
End Sub`,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(output).toEqual([text, text]);
		expect(files.readText('out.txt')).toBe(text + '\r\n"' + text + '"\r\n');
		expect(files.snapshot()['out.txt']).toEqual(
			Uint8Array.of(...bytes, 13, 10, 34, ...bytes, 34, 13, 10),
		);
	});

	it('retains the file layout of fixed-length fields and Binary strings', async () => {
		const { p, files, output } = fixture(
			cp,
			text,
			`Type Payload
 text As String * 5
End Type
Sub Main()
 Dim rec As Payload, s As String
 rec.text = "${text}"
 Open "data.bin" For Random As #1 Len = 5
 Put #1, 1, rec
 rec.text = ""
 Get #1, 1, rec
 Close #1
 Debug.Print rec.text
 s = "${text}"
 Open "raw.bin" For Binary As #1
 Put #1, , s
 s = Space(4)
 Get #1, 1, s
 Close #1
 Debug.Print s
End Sub`,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(output).toEqual([text + ' ', text]);
		expect(files.snapshot()['data.bin']).toEqual(Uint8Array.of(...bytes, 32));
		expect(files.snapshot()['raw.bin']).toEqual(Uint8Array.of(...bytes));
	});

	it('applies the code page to ANSI TextStreams only', async () => {
		const { p, files, output } = fixture(
			cp,
			text,
			`Sub Main()
 Dim fso As Object, stream As Object
 Set fso = CreateObject("Scripting.FileSystemObject")
 Set stream = fso.CreateTextFile("ansi.txt", True, False)
 stream.Write "${text}"
 stream.Close
 Set stream = fso.OpenTextFile("ansi.txt", 1, False, 0)
 Debug.Print stream.ReadAll
 stream.Close
 Set stream = fso.CreateTextFile("wide.txt", True, True)
 stream.Write "${text}"
 stream.Close
End Sub`,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(output).toEqual([text]);
		expect(files.snapshot()['ansi.txt']).toEqual(Uint8Array.of(...bytes));
		expect(files.snapshot()['wide.txt']).toEqual(
			new Uint8Array(Buffer.from('\ufeff' + text, 'utf16le')),
		);
	});
});

it('keeps session code pages independent and does not enable files', async () => {
	const source = `Function Main() As String
 Main=Chr$(163) & String$(2, 163) & CStr(Asc(Chr$(163)))
End Function
Sub Files()
 Open "none" For Input As #1
End Sub`;
	const programs = ([1250, 1251, 1252] as const).map((ansiCodePage) =>
		createInterpreter({
			modules: [{ name: 'M', kind: 'standard', source }],
			session: { locale: makeLocale({ ansiCodePage }) },
		}),
	);
	const results = await Promise.all(programs.map((p) => p.run('Main')));
	expect(results.map((r) => r.value)).toEqual([vStr('ŁŁŁ163'), vStr('ЈЈЈ163'), vStr('£££163')]);
	for (const p of programs)
		expect(await p.run('Files')).toMatchObject({ status: 'runtime', error: { number: 445 } });
});
