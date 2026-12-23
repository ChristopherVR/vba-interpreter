// File statements through the interpreter over an in-memory platform: what a program writes is what
// the host reads back, the sandbox refuses every file operation, and the platform's limits hold.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { createInterpreter } from './program';

function program(source: string, fs?: MemoryFileSystem, limits = {}) {
	const lines: string[] = [];
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: source.replace(/\r?\n/g, '\r\n') }],
		session: {
			debug: { print: (l) => lines.push(l) },
			...(fs ? { platform: browserPlatform({ files: fs }) } : {}),
		},
		limits,
	});
	return { p, lines };
}

describe('file statements', () => {
	it('writes, reads back and leaves the files for the host', async () => {
		const fs = new MemoryFileSystem({
			files: { 'in\\people.csv': '"Ann",42\r\n"Bob, Jr.",7\r\n' },
		});
		const { p, lines } = program(
			[
				'Sub Main()',
				'  Dim n As String, a As Long, total As Long',
				'  Open "in\\people.csv" For Input As #1',
				'  Do While Not EOF(1)',
				'    Input #1, n, a',
				'    total = total + a',
				'    Debug.Print n',
				'  Loop',
				'  Close #1',
				'  Open "out.txt" For Output As #2',
				'  Print #2, "Total:"; total',
				'  Write #2, "a", 1.5, True, Null',
				'End Sub',
			].join('\n'),
			fs,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(lines).toEqual(['Ann', 'Bob, Jr.']);
		// The file is still open: the end of the run wrote it back.
		expect(fs.readText('out.txt')).toBe('Total: 49 \r\n"a",1.5,#TRUE#,#NULL#\r\n');
	});

	it('keeps records in Binary and Random files', async () => {
		const fs = new MemoryFileSystem();
		const { p, lines } = program(
			[
				'Type Rec',
				'  Id As Integer',
				'  Name As String * 5',
				'  Score As Double',
				'End Type',
				'Sub Main()',
				'  Dim r As Rec, v As Variant',
				'  Open "data.bin" For Random As #1 Len = 15',
				'  r.Id = 1: r.Name = "Ann": r.Score = 2.5',
				'  Put #1, 1, r',
				'  r.Id = 2: r.Name = "Bob": r.Score = 4',
				'  Put #1, 2, r',
				'  Get #1, 1, r',
				'  Debug.Print r.Id; r.Name; r.Score; LOF(1); Loc(1)',
				'  Close #1',
				'  Open "v.bin" For Binary As #1',
				'  v = "hi": Put #1, , v',
				'  v = 7&: Put #1, , v',
				'  Get #1, 1, v: Debug.Print TypeName(v); v',
				'  Get #1, , v: Debug.Print TypeName(v); v; LOF(1)',
				'  Close',
				'End Sub',
			].join('\n'),
			fs,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(lines).toEqual([' 1 Ann   2.5  30  1 ', 'Stringhi', 'Long 7  12 ']);
	});

	it('lists, renames, copies and deletes', async () => {
		const fs = new MemoryFileSystem({ files: { 'a.txt': 'x', 'B.TXT': 'yy', 'c.log': '' } });
		const { p, lines } = program(
			[
				'Sub Main()',
				'  Dim f As String',
				'  f = Dir("*.txt")',
				'  Do While f <> ""',
				'    Debug.Print f; FileLen(f)',
				'    f = Dir()',
				'  Loop',
				'  MkDir "sub"',
				'  Name "a.txt" As "sub\\a2.txt"',
				'  FileCopy "B.TXT", "sub\\b.txt"',
				'  Kill "*.txt"',
				'  Debug.Print Dir("*.*"); "|"; Dir("sub\\"); "|"; Dir("sub", vbDirectory); GetAttr("sub")',
				'End Sub',
			].join('\n'),
			fs,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(lines).toEqual(['a.txt 1 ', 'B.TXT 2 ', 'c.log|a2.txt|sub 16 ']);
		expect(Object.keys(fs.snapshot()).sort()).toEqual(['c.log', 'sub\\a2.txt', 'sub\\b.txt']);
	});

	it("reports VBA's file errors to On Error", async () => {
		const fs = new MemoryFileSystem({ files: { 'a.txt': 'x' } });
		const { p, lines } = program(
			[
				'Sub Try(ByVal what As String)',
				'  On Error Resume Next',
				'  Select Case what',
				'    Case "missing": Open "nope.txt" For Input As #1',
				'    Case "twice": Open "a.txt" For Input As #1: Open "a.txt" For Output As #2',
				'    Case "number": Print #9, "x"',
				'    Case "mode": Open "a.txt" For Input As #3: Print #3, "x"',
				'    Case "past": Open "a.txt" For Input As #4: Line Input #4, what: Line Input #4, what',
				'    Case "drive": Open "D:\\x.txt" For Output As #5',
				'    Case "escape": Open "..\\x.txt" For Output As #5',
				'    Case "device": Open "NUL" For Output As #5',
				'    Case "kill": Kill "none*.txt"',
				'  End Select',
				'  Debug.Print what; Err.Number',
				'  Close',
				'End Sub',
				'Sub Main()',
				'  Dim w',
				'  For Each w In Array("missing", "twice", "number", "mode", "past", "drive", "escape", "device", "kill")',
				'    Try w',
				'  Next',
				'End Sub',
			].join('\n'),
			fs,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(lines).toEqual([
			'missing 53 ',
			'twice 55 ',
			'number 52 ',
			'mode 54 ',
			'x 62 ',
			'drive 68 ',
			'escape 76 ',
			'device 52 ',
			'kill 53 ',
		]);
	});

	it('refuses every file operation in the sandbox', async () => {
		const { p, lines } = program(
			[
				'Sub Main()',
				'  On Error Resume Next',
				'  Open "a.txt" For Output As #1: Debug.Print Err.Number; Err.Description: Err.Clear',
				'  Dim x: x = Dir("*"): Debug.Print Err.Number: Err.Clear',
				'  Kill "a.txt": Debug.Print Err.Number',
				'End Sub',
			].join('\n'),
		);
		await p.run('Main');
		expect(lines).toEqual([' 445 Open is not supported in this environment', ' 445 ', ' 445 ']);
	});

	it('closes and writes back the files on End', async () => {
		const fs = new MemoryFileSystem();
		const { p } = program(
			'Sub Main()\n  Open "e.txt" For Output As #1\n  Print #1, "kept"\n  End\nEnd Sub',
			fs,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'end' });
		expect(fs.readText('e.txt')).toBe('kept\r\n');
	});

	it('holds the platform limits: file size, open files and total bytes', async () => {
		const small = new MemoryFileSystem({
			limits: { maxFileBytes: 100, maxOpenFiles: 2 },
			maxTotalBytes: 150,
		});
		const { p, lines } = program(
			[
				'Sub Main()',
				'  On Error Resume Next',
				'  Open "a" For Output As #1: Print #1, String(200, "x"): Debug.Print Err.Number: Err.Clear',
				'  Open "b" For Output As #2: Open "c" For Output As #3: Debug.Print Err.Number: Err.Clear',
				'  Close',
				'End Sub',
			].join('\n'),
			small,
		);
		await p.run('Main');
		expect(lines).toEqual([' 61 ', ' 67 ']);
	});

	it('resolves a run whose write-back at the end fails, never rejecting', async () => {
		const full = () => new MemoryFileSystem({ maxTotalBytes: 10 });
		const leftOpen = [
			'Sub Main()',
			'  Open "a.txt" For Output As #1',
			'  Print #1, String(100, "x")',
			'  Open "b.txt" For Output As #2',
			'  Print #2, String(100, "x")',
		];
		const completes = program([...leftOpen, 'End Sub'].join('\n'), full()).p;
		expect(await completes.run('Main')).toMatchObject({ status: 'runtime', error: { number: 61 } });
		const fails = program([...leftOpen, '  Err.Raise 5', 'End Sub'].join('\n'), full()).p;
		expect(await fails.run('Main')).toMatchObject({ status: 'runtime', error: { number: 5 } });
		const ended = program([...leftOpen, '  End', 'End Sub'].join('\n'), full()).p;
		expect(await ended.run('Main')).toMatchObject({ status: 'end' });
	});

	// Observed on desktop Excel 16.0.20625: Binary Put of a Variant holding a Decimal writes the
	// 2-byte VarType (14) followed by the 16-byte OLE DECIMAL struct (18 bytes total).
	it('matches Excel on Binary Put/Get of a Variant holding a Decimal', async () => {
		const fs = new MemoryFileSystem();
		const { p, lines } = program(
			[
				'Sub Main()',
				'  Dim v As Variant, back As Variant',
				'  v = CDec("-12345.6789")',
				'  Open "d.dat" For Binary As #1',
				'  Put #1, , v',
				'  Seek #1, 1',
				'  Get #1, , back',
				'  Debug.Print LOF(1); TypeName(back); CStr(back)',
				'  Close #1',
				'End Sub',
			].join('\n'),
			fs,
		);
		expect(await p.run('Main')).toMatchObject({ status: 'completed' });
		expect(lines).toEqual([' 18 Decimal-12345.6789']);
		const hex = Array.from(fs.snapshot()['d.dat'] ?? [], (b) =>
			b.toString(16).toUpperCase().padStart(2, '0'),
		).join(' ');
		expect(hex).toBe('0E 00 0E 00 04 80 00 00 00 00 15 CD 5B 07 00 00 00 00');
	});
});
