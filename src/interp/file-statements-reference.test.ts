// Dir, Kill, SetAttr, Name, Open and Lock as their reference pages describe them: wildcards in
// bounded time, the system attribute, and the errors for what a statement cannot take.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import type { VbaFileAttributes, VbaFileSystem } from '../runtime/index';
import { createInterpreter } from './program';

async function run(source: string, files: VbaFileSystem = new MemoryFileSystem(), limits = {}) {
	const out: string[] = [];
	const body = /^\s*sub main/im.test(source) ? source : `Sub Main()\n${source}\nEnd Sub`;
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: body.replace(/\n/g, '\r\n') }],
		session: { platform: browserPlatform({ files }), debug: { print: (l) => out.push(l) } },
		limits,
	});
	const result = await p.run('Main');
	return { out, result };
}

/** A file system without the system flag, recording what `setAttributes` receives. */
function withoutSystem(seen: VbaFileAttributes[] = []): VbaFileSystem {
	const mem = new MemoryFileSystem({ files: { a: 'x' } });
	return {
		writable: true,
		stat: (p) => mem.stat(p),
		read: (p) => mem.read(p),
		write: (p, d) => mem.write(p, d),
		list: (p) => mem.list(p),
		remove: (p) => mem.remove(p),
		makeDirectory: (p) => mem.makeDirectory(p),
		removeDirectory: (p) => mem.removeDirectory(p),
		rename: (a, b) => mem.rename(a, b),
		setAttributes: (p, a) => {
			seen.push(a);
			mem.setAttributes(p, a);
		},
	};
}

describe('Dir and Kill wildcards', () => {
	it('match in bounded time, whatever the pattern', async () => {
		const files = () => new MemoryFileSystem({ files: { ['a'.repeat(200)]: 'x' } });
		const started = Date.now();
		for (const pattern of ['*a*a*a*a*a*b', `${'*a'.repeat(40)}*b`, `${'*?'.repeat(100)}*b`]) {
			const { out } = await run(
				`Debug.Print "["; Dir("${pattern}"); "]"
				On Error Resume Next
				Kill "${pattern}": Debug.Print Err.Number: Err.Clear
				CreateObject("Scripting.FileSystemObject").DeleteFile "${pattern}": Debug.Print Err.Number`,
				files(),
			);
			expect(out).toEqual(['[]', ' 53 ', ' 53 ']);
		}
		expect(Date.now() - started).toBeLessThan(5000);
	});

	it('list names without an extension for "*."', async () => {
		const files = new MemoryFileSystem({ files: { 's.txt': '', noext: '', other: '' } });
		const { out } = await run(
			'Debug.Print Dir("*."); Dir(); Dir(): Debug.Print Dir("n*."); "|"; Dir("s*.")',
			files,
		);
		expect(out).toEqual(['noextother', 'noext|']);
	});

	it('stay at the root for ".." in Dir', async () => {
		const files = new MemoryFileSystem({ files: { 'a.txt': '' } });
		expect((await run('Debug.Print Dir("..\\*"); Dir("..\\none")', files)).out).toEqual(['a.txt']);
	});

	it('answer paths that name the root without an internal error', async () => {
		const { out, result } = await run(`Debug.Print "["; Dir("."); "]"
			MkDir "x": Debug.Print Dir(".", vbDirectory); "|"; Dir(); "|"; Dir("x\\..", vbDirectory)
			ChDir "x": Debug.Print Dir("..", vbDirectory); "["; Dir(".."); "]"`);
		expect(result.ok).toBe(true);
		expect(out).toEqual(['[]', '.||.', '.[]']);
	});
});

describe('the system attribute', () => {
	it('is kept by SetAttr and File.Attributes, and hides a file from Dir and Kill', async () => {
		const files = new MemoryFileSystem({ files: { 's.txt': '' } });
		const { out } = await run(
			`SetAttr "s.txt", vbSystem
			Debug.Print GetAttr("s.txt"); "["; Dir("*"); "]"; Dir("*", vbSystem)
			Dim f: Set f = CreateObject("Scripting.FileSystemObject").GetFile("s.txt")
			SetAttr "s.txt", vbSystem + vbReadOnly + vbArchive: Debug.Print GetAttr("s.txt"); f.Attributes
			f.Attributes = 6: Debug.Print GetAttr("s.txt"); "["; Dir("*", vbSystem); "]"
			Debug.Print Dir("*", vbSystem + vbHidden)
			On Error Resume Next
			Kill "*": Debug.Print Err.Number
			SetAttr "s.txt", vbNormal: Debug.Print GetAttr("s.txt")`,
			files,
		);
		expect(out).toEqual([' 4 []s.txt', ' 37  37 ', ' 6 []', 's.txt', ' 53 ', ' 0 ']);
	});

	it('is refused, changing nothing, on a platform that does not keep it', async () => {
		const seen: VbaFileAttributes[] = [];
		const { out } = await run(
			`On Error Resume Next
			SetAttr "a", vbSystem + vbHidden: Debug.Print Err.Number: Err.Clear
			CreateObject("Scripting.FileSystemObject").GetFile("a").Attributes = 4
			Debug.Print Err.Number: Err.Clear
			SetAttr "a", vbHidden: Debug.Print Err.Number; GetAttr("a")`,
			withoutSystem(seen),
		);
		expect(out).toEqual([' 445 ', ' 445 ', ' 0  2 ']);
		expect(seen).toEqual([{ readOnly: false, hidden: true, archive: false, system: false }]);
	});
});

describe('what the file statements refuse', () => {
	it('SetAttr: attributes outside the documented set and open files', async () => {
		const files = new MemoryFileSystem({ files: { f: 'x' } });
		const { out } = await run(
			`Dim a: On Error Resume Next
			For Each a In Array(vbDirectory, 4096, -1, 64)
				SetAttr "f", a: Debug.Print Err.Number; GetAttr("f"): Err.Clear
			Next
			SetAttr "f", GetAttr("f") Or vbReadOnly: Debug.Print Err.Number; GetAttr("f")
			Open "f" For Input As #1: SetAttr "f", 0: Debug.Print Err.Number`,
			files,
		);
		expect(out).toEqual([' 5  32 ', ' 5  32 ', ' 5  32 ', ' 5  32 ', ' 0  33 ', ' 55 ']);
	});

	it('Name: another drive', async () => {
		const { out } = await run(
			`On Error Resume Next
			Name "f" As "D:\\b": Debug.Print Err.Number: Err.Clear
			Name "f" As "c:\\b": Debug.Print Err.Number; Dir("b")`,
			new MemoryFileSystem({ files: { f: 'x' } }),
		);
		expect(out).toEqual([' 74 ', ' 0 b']);
	});

	it('Open: read access to a file opened for writing, leaving the file as it was', async () => {
		const files = new MemoryFileSystem({ files: { f: 'keep' } });
		const { out } = await run(
			`On Error Resume Next
			Open "f" For Output Access Read As #1: Debug.Print Err.Number: Err.Clear
			Open "f" For Append Access Read As #1: Debug.Print Err.Number: Err.Clear
			Open "f" For Append Access Write As #1: Debug.Print Err.Number: Close
			Open "f" For Append Access Read Write As #1: Debug.Print Err.Number`,
			files,
		);
		expect(out).toEqual([' 54 ', ' 54 ', ' 0 ', ' 0 ']);
		expect(files.readText('f')).toBe('keep');
	});

	it('Lock and Unlock: a range that is no position, after evaluating it', async () => {
		const { out } = await run(`Function F(n)
			Debug.Print "F"; n: F = n
		End Function
		Sub Main()
			On Error Resume Next
			Open "a" For Binary As #1
			Lock #1, F(1) To F(2): Debug.Print Err.Number: Err.Clear
			Unlock #1, F(1) To F(2): Debug.Print Err.Number: Err.Clear
			Lock #1: Unlock #1: Lock #1, To 5: Unlock #1, To 5: Debug.Print Err.Number: Err.Clear
			Unlock #1, "abc": Debug.Print Err.Number: Err.Clear
			Lock #1, 0: Debug.Print Err.Number: Err.Clear
			Lock #1, 5 To 2: Debug.Print Err.Number: Err.Clear
			Open "b" For Output As #2: Lock #2, 0: Debug.Print Err.Number
		End Sub`);
		expect(out).toEqual([
			'F 1 ',
			'F 2 ',
			' 0 ',
			'F 1 ',
			'F 2 ',
			' 0 ',
			' 0 ',
			' 13 ',
			' 63 ',
			' 63 ',
			' 0 ',
		]);
	});
});

describe('values read from files', () => {
	it('a Date outside the date range raises an error where it is shown or taken apart', async () => {
		const { out } = await run(`Dim t As Date, d As Double, s As String
			Open "b" For Binary As #1
			d = -1.9E+165: Put #1, , d
			Get #1, 1, t
			On Error Resume Next
			s = CStr(t): Debug.Print Err.Number; Len(s): Err.Clear
			s = Format(t, "yyyy-mm-dd hh:nn"): Debug.Print Err.Number; Len(s): Err.Clear
			Debug.Print Year(t): Debug.Print Err.Number: Err.Clear
			Open "w" For Output As #2: Write #2, t: Debug.Print Err.Number: Err.Clear
			t = #12/31/9999 11:59:59 PM#: s = Format(t, "yyyy ww"): Debug.Print Err.Number; s`);
		expect(out).toEqual([' 6  0 ', ' 6  0 ', ' 13 ', ' 6 ', ' 0 9999 53']);
	});

	it('Input # reads a field with a long run of spaces in linear time', async () => {
		const files = new MemoryFileSystem({ files: { f: `a${' '.repeat(300_000)}b  ,c` } });
		const { out } = await run(
			'Dim a, b: Open "f" For Input As #1: Input #1, a, b: Debug.Print Len(a); b',
			files,
			{ maxMillis: 4000 },
		);
		expect(out).toEqual([' 300002 c']);
	});
});
