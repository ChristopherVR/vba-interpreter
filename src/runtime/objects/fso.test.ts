// Scripting.FileSystemObject without a file system: the path functions still work, everything
// that would touch a file raises 445, and the platform's own objects come before the built-ins.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../../browser/index';
import { createInterpreter } from '../../interp/program';
import { hostClass } from '../host-class';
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
