// FileSystemObject's copying, moving, deleting, listing, sizes, path text and drives, as the
// reference pages of its members describe them.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { absolutePath } from '../runtime/files/absolute';
import { buildPath } from '../runtime/objects/fso-paths';
import type { VbaFileSystem } from '../runtime/index';
import { createInterpreter } from './program';

async function run(source: string, files: VbaFileSystem = new MemoryFileSystem(), limits = {}) {
	const out: string[] = [];
	const body = /^\s*sub main/im.test(source)
		? source
		: `Sub Main()\nDim f: Set f = CreateObject("Scripting.FileSystemObject")\n${source}\nEnd Sub`;
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: body.replace(/\n/g, '\r\n') }],
		session: { platform: browserPlatform({ files }), debug: { print: (l) => out.push(l) } },
		limits,
	});
	const result = await p.run('Main');
	return { out, result };
}

const seeded = (files: Record<string, string>, folders: string[] = []) => {
	const fs = new MemoryFileSystem({ files });
	for (const f of folders) fs.makeDirectory([f]);
	return fs;
};
const names = (fs: MemoryFileSystem) => Object.keys(fs.snapshot()).sort();

describe('the destination of CopyFile, MoveFile, CopyFolder and MoveFolder', () => {
	it('must be an existing folder for a wildcard source', async () => {
		const fs = seeded({ 'a.txt': 'a', 'b.txt': 'b', 'x1\\p': '', 'x2\\q': '' });
		const before = names(fs);
		const { out } = await run(
			`On Error Resume Next
			f.CopyFile "*.txt", "nodir": Debug.Print Err.Number: Err.Clear
			f.MoveFile "*.txt", "nodir": Debug.Print Err.Number: Err.Clear
			f.CopyFolder "x*", "nodir": Debug.Print Err.Number: Err.Clear
			f.MoveFolder "x*", "nodir": Debug.Print Err.Number: Err.Clear
			Debug.Print f.FolderExists("nodir"); f.FileExists("nodir")`,
			fs,
		);
		expect(out).toEqual([' 76 ', ' 76 ', ' 76 ', ' 76 ', 'FalseFalse']);
		expect(names(fs)).toEqual(before);
	});

	it('takes every match of a wildcard, with or without a trailing separator', async () => {
		const fs = seeded({ 'a.txt': 'a', 'b.txt': 'b', 'x1\\p': '' }, ['t', 'u']);
		const { result } = await run(
			'f.CopyFile "*.txt", "t": f.MoveFile "*.txt", "u\\": f.CopyFolder "x*", "t"',
			fs,
		);
		expect(result.ok).toBe(true);
		expect(names(fs)).toEqual([
			't\\a.txt',
			't\\b.txt',
			't\\x1\\p',
			'u\\a.txt',
			'u\\b.txt',
			'x1\\p',
		]);
	});

	it('is the new name without a trailing separator: an existing folder is an error', async () => {
		const fs = seeded({ 'a.txt': 'a', 's\\b': '' }, ['t']);
		const before = names(fs);
		const { out } = await run(
			`On Error Resume Next
			f.CopyFile "a.txt", "t": Debug.Print Err.Number: Err.Clear
			f.MoveFile "a.txt", "t": Debug.Print Err.Number: Err.Clear
			f.MoveFolder "s", "t": Debug.Print Err.Number: Err.Clear
			f.GetFile("a.txt").Copy "t": Debug.Print Err.Number: Err.Clear
			f.GetFolder("s").Move "t": Debug.Print Err.Number: Err.Clear`,
			fs,
		);
		expect(out).toEqual([' 70 ', ' 58 ', ' 58 ', ' 70 ', ' 58 ']);
		expect(names(fs)).toEqual(before);
	});

	it('merges a copied folder into an existing one, or into it with a trailing separator', async () => {
		const fs = seeded({ 's\\a.txt': 'new', 's\\in\\c': '' }, ['t', 'u', 'v']);
		await run('f.CopyFolder "s", "t": f.GetFolder("s").Copy "u": f.CopyFolder "s", "v\\"', fs);
		expect(names(fs)).toEqual([
			's\\a.txt',
			's\\in\\c',
			't\\a.txt',
			't\\in\\c',
			'u\\a.txt',
			'u\\in\\c',
			'v\\s\\a.txt',
			'v\\s\\in\\c',
		]);
	});

	it('keeps an existing file when OverWriteFiles is False', async () => {
		const fs = seeded({ 's\\a.txt': 'new', 't\\a.txt': 'old' });
		const { out } = await run(
			`On Error Resume Next
			f.CopyFolder "s", "t", False: Debug.Print Err.Number; f.FolderExists("t\\s")`,
			fs,
		);
		expect(out).toEqual([' 58 False']);
		expect(fs.readText('t\\a.txt')).toBe('old');
	});
});

describe('attributes of files and folders', () => {
	it('do not hide entries from Files and SubFolders', async () => {
		const { out } = await run(
			`SetAttr "d\\h", vbHidden: SetAttr "d\\s", vbSystem
			f.CreateFolder "d\\hs": f.GetFolder("d\\hs").Attributes = 2
			Debug.Print f.GetFolder("d").Files.Count; f.GetFolder("d").SubFolders.Count
			Dim x: For Each x In f.GetFolder("d").Files: Debug.Print x.Name;: Next`,
			seeded({ 'd\\a': '', 'd\\h': '', 'd\\s': '' }),
		);
		expect(out.join('')).toBe(' 3  1 ahs');
	});

	it('protect a read-only folder, itself or inside another, from DeleteFolder without Force', async () => {
		const fs = seeded({ 'd\\in\\a': '', 'e\\b': '' });
		const { out } = await run(
			`f.GetFolder("d\\in").Attributes = 1: f.GetFolder("e").Attributes = 1
			On Error Resume Next
			f.DeleteFolder "d": Debug.Print Err.Number; f.FolderExists("d\\in"): Err.Clear
			f.GetFolder("e").Delete: Debug.Print Err.Number; f.FileExists("e\\b"): Err.Clear
			f.DeleteFolder "d", True: f.GetFolder("e").Delete True
			Debug.Print Err.Number; f.FolderExists("d"); f.FolderExists("e")`,
			fs,
		);
		expect(out).toEqual([' 70 True', ' 70 True', ' 0 FalseFalse']);
	});
});

describe('sizes past a Long', () => {
	it('are a Double', async () => {
		const mem = seeded({ 'd\\big': '' });
		const big = { kind: 'file' as const, size: 3e9, modified: new Date(0) };
		const files = Object.assign(Object.create(mem) as MemoryFileSystem, {
			stat: (p: readonly string[]) => (p.length === 2 ? big : mem.stat(p)),
			list: () => [{ name: 'big', ...big }],
		});
		const { out } = await run(
			`Dim s: s = f.GetFile("d\\big").Size: Debug.Print TypeName(s); s + 1
			s = f.GetFolder("d").Size: Debug.Print TypeName(s); s`,
			files,
		);
		expect(out).toEqual(['Double 3000000001 ', 'Double 3000000000 ']);
	});
});

describe('path text', () => {
	it('GetAbsolutePathName follows its table', () => {
		const cwd = ['mydocuments', 'reports'];
		const at = (p: string) => absolutePath(p, 'C', cwd);
		expect(at('c:')).toBe('C:\\mydocuments\\reports');
		expect(at('c:..')).toBe('C:\\mydocuments');
		expect(at('c:\\\\\\')).toBe('C:\\');
		expect(at('c:*.*\\may97')).toBe('C:\\mydocuments\\reports\\*.*\\may97');
		expect(at('region1')).toBe('C:\\mydocuments\\reports\\region1');
		expect(at('c:\\..\\..\\mydocuments')).toBe('C:\\mydocuments');
	});

	it('GetAbsolutePathName passes shares and other drives through', async () => {
		const { out, result } = await run(`f.CreateFolder "w": ChDir "w"
			Debug.Print f.GetAbsolutePathName("")
			Debug.Print f.GetAbsolutePathName("\\\\s\\h\\x")
			Debug.Print f.GetAbsolutePathName("d:\\q")`);
		expect(result.ok).toBe(true);
		expect(out).toEqual(['C:\\w', '\\\\s\\h\\x', 'd:\\q']);
		expect(absolutePath('//s/h/../../x/.', 'C', [])).toBe('\\\\s\\h\\x');
	});

	it('takes no path longer than Windows does', () => {
		expect(() => absolutePath('\\'.repeat(40_000), 'C', [])).toThrow(/Bad file name/);
	});

	it('BuildPath trims many separators in linear time', () => {
		const started = Date.now();
		expect(buildPath(`${'/'.repeat(1_000_000)}x`, 'a').length).toBe(1_000_003);
		expect(buildPath(`x${'/'.repeat(1_000_000)}`, 'a')).toBe('x\\a');
		expect(Date.now() - started).toBeLessThan(2000);
	});
});

describe('drives', () => {
	it('exist by letter or root only', async () => {
		const { out } = await run(
			`Dim d: For Each d In Array("C", "c:", "C:\\", "cat", "C:\\Users", "", "D")
				Debug.Print f.DriveExists(d);
			Next`,
		);
		expect(out.join('')).toBe('TrueTrueTrueFalseFalseFalseFalse');
	});

	it('take a new volume name through the platform, else 445', async () => {
		let name = 'SYS';
		const source = `On Error Resume Next
			Dim d: Set d = f.GetDrive("C:")
			d.VolumeName = "NEW": Debug.Print Err.Number
			If Err = 0 Then Debug.Print d.VolumeName`;
		const files = (extra: object) => Object.assign(new MemoryFileSystem(), extra);
		const named = files({
			driveInfo: () => ({ volumeName: name }),
			setVolumeName: (n: string) => {
				name = n;
			},
		});
		expect((await run(source, named)).out).toEqual([' 0 ', 'NEW']);
		expect((await run(source, files({}))).out).toEqual([' 445 ']);
		const readOnly = new MemoryFileSystem({ writable: false });
		expect((await run(source, readOnly)).out).toEqual([' 70 ']);
	});
});
