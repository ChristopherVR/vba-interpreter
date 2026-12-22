// Scripting.FileSystemObject without a file system: the path functions still work, everything
// that would touch a file raises 445, and the platform's own objects come before the built-ins.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../../browser/index';
import { createInterpreter } from '../../interp/program';
import { isValidName } from '../files/paths';
import { hostClass } from '../host-class';
import type { VbaFilePath } from '../platform';
import { vStr } from '../value';
import {
	baseNameOf,
	buildPath,
	driveOf,
	extensionOf,
	fileNameOf,
	parentOf,
	tempName,
} from './fso-paths';

async function run(
	lines: string[],
	platform?: ReturnType<typeof browserPlatform>,
	limits: { maxStringLength?: number } = {},
) {
	const out: string[] = [];
	const p = createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: [
					'Sub Main()',
					'  Dim fso As Object',
					'  Set fso = CreateObject("Scripting.FileSystemObject")',
					...lines,
					'End Sub',
				].join('\r\n'),
			},
		],
		session: { debug: { print: (l) => out.push(l) }, ...(platform ? { platform } : {}) },
		limits,
	});
	const result = await p.run('Main');
	return { result, out };
}

describe('FileSystemObject path functions', () => {
	it('split paths as Excel does', () => {
		expect(fileNameOf('C:\\a\\b.tar.gz')).toBe('b.tar.gz');
		expect(baseNameOf('C:\\a\\b.tar.gz')).toBe('b.tar');
		expect(extensionOf('.hidden')).toBe('hidden');
		expect(baseNameOf('noext.')).toBe('noext');
		expect(parentOf('a\\b\\')).toBe('a');
		expect(parentOf('C:\\a')).toBe('C:\\');
		expect(parentOf('\\\\srv\\share\\x.doc')).toBe('\\\\srv\\share');
		expect(driveOf('\\\\srv\\share\\x.doc')).toBe('\\\\srv\\share');
		expect(fileNameOf('C:\\')).toBe('');
		expect(buildPath('a\\', '\\b')).toBe('a\\b');
		expect(buildPath('', 'b')).toBe('b');
		expect(tempName(() => 0.5)).toBe('rad80000.tmp');
	});
});

describe('FileSystemObject in the sandbox', () => {
	it('keeps its path functions and refuses the rest with 445', async () => {
		const { out } = await run([
			'  On Error Resume Next',
			'  Debug.Print fso.GetBaseName("C:\\x\\report.xlsx"); fso.BuildPath("a", "b")',
			'  Dim e: e = fso.FileExists("a.txt"): Debug.Print Err.Number: Err.Clear',
			'  Dim t: Set t = fso.OpenTextFile("a.txt"): Debug.Print Err.Number: Err.Clear',
			'  Dim d: Set d = fso.GetSpecialFolder(2): Debug.Print Err.Number',
		]);
		expect(out).toEqual(['reporta\\b', ' 445 ', ' 445 ', ' 445 ']);
	});

	it('lets a platform register its own classes, which come first', async () => {
		const custom = hostClass<null>({
			name: 'Greeter',
			members: { Hello: { get: () => vStr('hi') } },
		});
		const platform = browserPlatform({
			files: new MemoryFileSystem(),
			objects: { 'Acme.Greeter': () => custom(null) },
		});
		const { out } = await run(
			['  Debug.Print CreateObject("acme.greeter").Hello; TypeName(fso)'],
			platform,
		);
		expect(out).toEqual(['hiFileSystemObject']);
	});
});

describe('names a program gives a Folder object', () => {
	it('reach the platform only as checked paths under its root', async () => {
		const files = new MemoryFileSystem({ files: { 'sub\\keep.txt': 'k' } });
		const seen: VbaFilePath[] = [];
		const recording = new Proxy(files, {
			get(target, key, receiver) {
				const value = Reflect.get(target, key, receiver);
				if (typeof value !== 'function') return value;
				return (...args: unknown[]) => {
					for (const a of args) if (Array.isArray(a)) seen.push(a as VbaFilePath);
					return value.apply(target, args);
				};
			},
		});
		const names = [
			'..\\escape.txt',
			'x\\..\\..\\..\\up.txt',
			'CON',
			'a.txt:ads',
			'trail.',
			'*?',
			'C:\\abs.txt',
			'\\\\server\\share\\x',
			'D:\\other.txt',
		];
		const { out } = await run(
			[
				'  On Error Resume Next',
				'  Dim fo: Set fo = fso.GetFolder("sub")',
				...names.flatMap((n) => [
					`  Err.Clear: fo.CreateTextFile("${n}").Close: Debug.Print Err.Number`,
					`  Err.Clear: fo.SubFolders.Add "${n}F": Debug.Print Err.Number`,
				]),
			],
			browserPlatform({ files: recording }),
		);
		expect(out.map(Number)).toEqual([
			0, 0, 76, 76, 52, 0, 52, 52, 52, 0, 52, 52, 0, 0, 52, 52, 68, 68,
		]);
		for (const path of seen)
			for (const name of path) expect([name, isValidName(name)]).toEqual([name, true]);
		expect(Object.keys(files.snapshot()).sort()).toEqual([
			'abs.txt',
			'escape.txt',
			'sub\\keep.txt',
		]);
	});
});

describe('TextStream', () => {
	it('writes and reads a file through the platform', async () => {
		const files = new MemoryFileSystem();
		const { out, result } = await run(
			[
				'  Dim ts As Object',
				'  Set ts = fso.CreateTextFile("notes.txt")',
				'  ts.WriteLine "one": ts.WriteLine "two": ts.Close',
				'  Set ts = fso.OpenTextFile("notes.txt")',
				'  Do Until ts.AtEndOfStream',
				'    Debug.Print ts.Line; ts.ReadLine',
				'  Loop',
				'  ts.Close',
			],
			browserPlatform({ files }),
		);
		expect(result.ok).toBe(true);
		expect(out).toEqual([' 1 one', ' 2 two']);
		expect(files.readText('notes.txt')).toBe('one\r\ntwo\r\n');
	});

	it('writes back a stream left open at the end of the run', async () => {
		const files = new MemoryFileSystem();
		await run(['  fso.CreateTextFile("open.txt").Write "kept"'], browserPlatform({ files }));
		expect(files.readText('open.txt')).toBe('kept');
	});

	it('reads no more than the string limit allows (error 14)', async () => {
		const files = new MemoryFileSystem({ files: { 'big.txt': 'x'.repeat(5000) } });
		const reads = ['ReadAll', 'ReadLine', 'Read(5000)', 'Read(10)'];
		const { out } = await run(
			[
				'  On Error Resume Next',
				'  Dim s As String',
				...reads.map(
					(r) =>
						`  Err.Clear: s = "": s = fso.OpenTextFile("big.txt").${r}: Debug.Print Err.Number; Len(s)`,
				),
			],
			browserPlatform({ files }),
			{ maxStringLength: 1000 },
		);
		expect(out).toEqual([' 14  0 ', ' 14  0 ', ' 14  0 ', ' 0  10 ']);
	});
});

describe('FileSystemObject drives, special folders, types and versions', () => {
	const exe = new Uint8Array(64);
	exe.set([0x4d, 0x5a]);
	exe.set([0xbd, 0x04, 0xef, 0xfe, 0, 0, 1, 0, 2, 0, 1, 0, 4, 0, 3, 0], 32);
	const files = (extra: object = {}) =>
		browserPlatform({
			files: Object.assign(
				new MemoryFileSystem({ files: { 'a.txt': 'x', 'b.dat': 'x', 'tmp/c': 'x', 'p.exe': exe } }),
				extra,
			),
		});

	it("has the platform's one drive", async () => {
		const { out, result } = await run(
			[
				'Dim d As Object: Set d = fso.GetDrive("c:\\")',
				'Debug.Print d; d.DriveLetter; d.DriveType; d.IsReady; d.RootFolder; fso.Drives.Count',
				'Debug.Print TypeName(d); d Is fso.GetFile("a.txt").Drive; d.FreeSpace; d.FileSystem',
				'For Each d In fso.Drives: Debug.Print d.Path: Next',
				'On Error Resume Next',
				'Set d = fso.GetDrive("Q"): Debug.Print Err.Number: Err.Clear',
				'Set d = fso.GetDrive("abc"): Debug.Print Err.Number: Err.Clear',
				'Debug.Print fso.GetDrive("C").VolumeName: Debug.Print Err.Number',
			],
			files({ driveInfo: () => ({ freeSpace: 5e9, fileSystem: 'NTFS' }) }),
		);
		expect(result.status).toBe('completed');
		expect(out).toEqual(
			['C:C 2 TrueC:\\ 1 ', 'DriveTrue 5000000000 NTFS', 'C:', '68', '5', '445'].map((l) =>
				/^\d+$/.test(l) ? ` ${l} ` : l,
			),
		);
	});

	it('finds the special folders the platform names', async () => {
		const { out } = await run(
			[
				'Debug.Print fso.GetSpecialFolder(2).Path; fso.GetSpecialFolder(2).Files.Count',
				'On Error Resume Next',
				'Debug.Print fso.GetSpecialFolder(0).Path: Debug.Print Err.Number: Err.Clear',
				'Debug.Print fso.GetSpecialFolder(3).Path: Debug.Print Err.Number',
			],
			files({ specialFolders: { temporary: 'C:\\tmp' } }),
		);
		expect(out).toEqual(['C:\\tmp 1 ', ' 445 ', ' 5 ']);
	});

	it('describes types and reads versions', async () => {
		const { out } = await run(
			[
				'Debug.Print fso.GetFile("a.txt").Type; ","; fso.GetFile("b.dat").Type; ","; fso.GetFolder("tmp").Type',
				'Debug.Print "[" & fso.GetFileVersion("p.exe") & "][" & fso.GetFileVersion("a.txt") & "]"',
				'On Error Resume Next',
				'Debug.Print fso.GetFileVersion("none"): Debug.Print Err.Number',
			],
			files(),
		);
		expect(out).toEqual(['Text Document,DAT File,File folder', '[1.2.3.4][]', ' 53 ']);
	});
});
