// The Node platform: a program sees only the folder it was given, writes only when allowed, and
// reads only the environment variables the host listed. Hostile paths and links never lead out.
import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
	existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInterpreter } from '../interp/program';
import { NodeFileSystem, nodePlatform } from './index';

let base: string;
let root: string;
let outside: string;

beforeEach(() => {
	base = mkdtempSync(join(tmpdir(), 'vba-node-platform-'));
	root = join(base, 'root');
	outside = join(base, 'outside');
	mkdirSync(root);
	mkdirSync(outside);
	writeFileSync(join(root, 'in.txt'), 'hello\r\n');
	writeFileSync(join(outside, 'secret.txt'), 'secret');
});

afterEach(() => {
	rmSync(base, { recursive: true, force: true });
});

async function run(source: string, platform = nodePlatform({ root, write: true })) {
	const lines: string[] = [];
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: source.replace(/\r?\n/g, '\r\n') }],
		session: { platform, debug: { print: (l) => lines.push(l) } },
	});
	const result = await p.run('Main');
	return { result, lines };
}

/** Runs `statement` with On Error Resume Next and returns Err.Number. */
async function errorOf(statement: string, platform?: ReturnType<typeof nodePlatform>) {
	const { lines } = await run(
		`Sub Main()\n  On Error Resume Next\n  ${statement}\n  Debug.Print Err.Number\nEnd Sub`,
		platform,
	);
	return Number(lines[0]);
}

/** Makes a link to a folder: a junction on Windows (no privilege needed), a symlink elsewhere. */
function linkFolder(target: string, at: string): boolean {
	try {
		symlinkSync(target, at, process.platform === 'win32' ? 'junction' : 'dir');
		return true;
	} catch {
		return false;
	}
}

describe('nodePlatform files', () => {
	it('reads and writes inside the root', async () => {
		const { result, lines } = await run(
			[
				'Sub Main()',
				'  Dim s As String',
				'  Open "in.txt" For Input As #1: Line Input #1, s: Close #1',
				'  MkDir "out"',
				'  Open "out\\copy.txt" For Output As #1: Print #1, UCase(s): Close #1',
				'  Debug.Print s; " "; FileLen("out\\copy.txt"); Dir("out\\*.txt"); CurDir',
				'End Sub',
			].join('\n'),
		);
		expect(result.ok).toBe(true);
		expect(lines).toEqual(['hello  7 copy.txtC:\\']);
		expect(readFileSync(join(root, 'out', 'copy.txt'), 'latin1')).toBe('HELLO\r\n');
	});

	it('never leaves the root through hostile paths', async () => {
		const hostile: Record<string, number> = {
			'Open "..\\outside\\secret.txt" For Input As #1': 76,
			'Open "\\..\\outside\\secret.txt" For Input As #1': 76,
			'Open "C:\\..\\..\\Windows\\win.ini" For Input As #1': 76,
			'Open "D:\\x.txt" For Input As #1': 68,
			'Open "\\\\server\\share\\x.txt" For Input As #1': 52,
			'Open "\\\\?\\C:\\Windows\\win.ini" For Input As #1': 52,
			'Open "\\\\.\\PhysicalDrive0" For Binary As #1': 52,
			'Open "CON" For Output As #1': 52,
			'Open "nul.txt" For Output As #1': 52,
			'Open "in.txt:stream" For Output As #1': 52,
			'Open "in.txt::$DATA" For Input As #1': 52,
			'Open "in.txt." For Input As #1': 52,
			'Kill "..\\outside\\*.*"': 76,
			'ChDir ".."': 76,
			'MkDir "..\\escape"': 76,
			'Name "in.txt" As "..\\outside\\moved.txt"': 76,
			'FileCopy "..\\outside\\secret.txt", "stolen.txt"': 76,
		};
		for (const [statement, number] of Object.entries(hostile))
			expect([statement, await errorOf(statement)]).toEqual([statement, number]);
		expect(readFileSync(join(outside, 'secret.txt'), 'utf8')).toBe('secret');
		expect(existsSync(join(base, 'escape'))).toBe(false);
		expect(existsSync(join(root, 'stolen.txt'))).toBe(false);
	});

	it('refuses links that lead out of the root', async (ctx) => {
		if (!linkFolder(outside, join(root, 'link'))) ctx.skip();
		expect(await errorOf('Open "link\\secret.txt" For Input As #1')).toBe(75);
		expect(await errorOf('Open "link\\new.txt" For Output As #1')).toBe(75);
		expect(await errorOf('Kill "link\\secret.txt"')).toBe(75);
		const { lines } = await run(
			'Sub Main()\n  Debug.Print "[" & Dir("*", vbDirectory) & "]"\nEnd Sub',
		);
		// The link is not listed: what it points at is outside.
		expect(lines).toEqual(['[in.txt]']);
		expect(existsSync(join(outside, 'new.txt'))).toBe(false);
	});

	it('allows links that stay inside the root', async (ctx) => {
		mkdirSync(join(root, 'real'));
		writeFileSync(join(root, 'real', 'a.txt'), 'a');
		if (!linkFolder(join(root, 'real'), join(root, 'alias'))) ctx.skip();
		expect(await errorOf('Open "alias\\a.txt" For Input As #1: Close')).toBe(0);
	});

	it('is read-only unless write is granted', async () => {
		const readOnly = nodePlatform({ root });
		expect(await errorOf('Open "in.txt" For Input As #1: Close', readOnly)).toBe(0);
		expect(await errorOf('Open "x.txt" For Output As #1', readOnly)).toBe(75);
		expect(await errorOf('Kill "in.txt"', readOnly)).toBe(75);
		expect(await errorOf('MkDir "d"', readOnly)).toBe(75);
		expect(await errorOf('Name "in.txt" As "b.txt"', readOnly)).toBe(75);
		expect(existsSync(join(root, 'in.txt'))).toBe(true);
	});

	it('refuses files over the size limit and too many open files', async () => {
		const small = nodePlatform({
			root,
			write: true,
			limits: { maxFileBytes: 16, maxOpenFiles: 1 },
		});
		writeFileSync(join(root, 'big.txt'), 'x'.repeat(100));
		expect(await errorOf('Open "big.txt" For Input As #1', small)).toBe(7);
		expect(await errorOf('Open "o.txt" For Output As #1: Print #1, String(40, "y")', small)).toBe(
			61,
		);
		expect(
			await errorOf('Open "a.txt" For Output As #1: Open "b.txt" For Output As #2', small),
		).toBe(67);
	});

	it('has no file system without a root', async () => {
		expect(await errorOf('Open "in.txt" For Input As #1', nodePlatform())).toBe(445);
	});

	it('needs an existing folder for its root', () => {
		expect(() => new NodeFileSystem({ root: join(base, 'missing') })).toThrow();
	});
});

describe('nodePlatform objects', () => {
	it('runs FileSystemObject and TextStream over the asynchronous file system', async () => {
		const { result, lines } = await run(
			[
				'Sub Main()',
				'  Dim fso As Object, ts As Object, f As Object',
				'  Set fso = CreateObject("Scripting.FileSystemObject")',
				'  fso.CreateFolder "logs"',
				'  Set ts = fso.CreateTextFile("logs\\a.log")',
				'  ts.WriteLine "alpha": ts.Close',
				'  fso.CopyFile "logs\\a.log", "logs\\b.log"',
				'  For Each f In fso.GetFolder("logs").Files',
				'    Debug.Print f.Name; f.Size',
				'  Next',
				'  Debug.Print fso.OpenTextFile("logs\\b.log").ReadLine',
				'End Sub',
			].join('\n'),
		);
		expect(result.ok).toBe(true);
		expect(lines).toEqual(['a.log 7 ', 'b.log 7 ', 'alpha']);
		expect(readFileSync(join(root, 'logs', 'b.log'), 'latin1')).toBe('alpha\r\n');
	});
});

describe('nodePlatform environment', () => {
	it('shows only the listed variables', async () => {
		process.env.VBA_PLATFORM_TEST = 'visible';
		process.env.VBA_PLATFORM_HIDDEN = 'hidden';
		try {
			const { lines } = await run(
				'Sub Main()\n  Debug.Print "[" & Environ("VBA_PLATFORM_TEST") & "|" & Environ("VBA_PLATFORM_HIDDEN") & "]"\nEnd Sub',
				nodePlatform({ env: ['VBA_PLATFORM_TEST'] }),
			);
			expect(lines).toEqual(['[visible|]']);
			const none = await run(
				'Sub Main()\n  Debug.Print "[" & Environ("VBA_PLATFORM_TEST") & "]"\nEnd Sub',
				nodePlatform(),
			);
			expect(none.lines).toEqual(['[]']);
		} finally {
			delete process.env.VBA_PLATFORM_TEST;
			delete process.env.VBA_PLATFORM_HIDDEN;
		}
	});
});
