// File work is bounded like the rest of a run: an operation still waiting on its platform stops
// when the run ends (its time limit, a cancel, the program disposed), a folder is never copied
// into itself under another name, and open files share one memory budget.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import {
	EventHub,
	hostClass,
	type VbaFilePath,
	type VbaFileStat,
	type VbaFileSystem,
} from '../runtime/index';
import { createInterpreter } from './program';

function program(lines: string[], files: VbaFileSystem, limits = {}) {
	const out: string[] = [];
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: lines.join('\r\n') }],
		session: { platform: browserPlatform({ files }), debug: { print: (l) => out.push(l) } },
		limits,
	});
	return { p, out };
}

/** A memory file system whose every call waits a little, counting the writes it receives. */
function slow(inner: MemoryFileSystem): VbaFileSystem & { writes: number } {
	const wait = () => new Promise((r) => setTimeout(r, 1));
	const fs = {
		writes: 0,
		writable: true,
		stat: async (p: VbaFilePath) => (await wait(), inner.stat(p)),
		read: async (p: VbaFilePath) => (await wait(), inner.read(p)),
		write: async (p: VbaFilePath, d: Uint8Array) => {
			await wait();
			fs.writes++;
			inner.write(p, d);
		},
		list: async (p: VbaFilePath) => (await wait(), inner.list(p)),
		remove: async (p: VbaFilePath) => (await wait(), inner.remove(p)),
		makeDirectory: async (p: VbaFilePath) => (await wait(), inner.makeDirectory(p)),
		removeDirectory: async (p: VbaFilePath) => (await wait(), inner.removeDirectory(p)),
		rename: async (a: VbaFilePath, b: VbaFilePath) => (await wait(), inner.rename(a, b)),
	};
	return fs;
}

function manyFiles(n: number): MemoryFileSystem {
	const files: Record<string, string> = {};
	for (let i = 0; i < n; i++) files[`src\\f${i}.txt`] = 'x';
	return new MemoryFileSystem({ files });
}

const settle = () => new Promise((r) => setTimeout(r, 100));

describe('file work and the run that started it', () => {
	it('stops a folder copy in flight when the run hits its time limit', async () => {
		const fs = slow(manyFiles(400));
		const { p } = program(
			[
				'Sub Main()',
				'  CreateObject("Scripting.FileSystemObject").CopyFolder "src", "dst"',
				'End Sub',
			],
			fs,
			{ maxMillis: 150 },
		);
		expect(await p.run('Main')).toMatchObject({ status: 'limit' });
		const atEnd = fs.writes;
		expect(atEnd).toBeLessThan(400);
		await settle();
		// At most the call already waiting on the platform completes.
		expect(fs.writes - atEnd).toBeLessThanOrEqual(1);
	});

	it('stops file work in flight when the program is disposed', async () => {
		const fs = slow(manyFiles(400));
		const { p } = program(
			[
				'Sub Main()',
				'  CreateObject("Scripting.FileSystemObject").CopyFolder "src", "dst"',
				'End Sub',
			],
			fs,
		);
		const running = p.run('Main');
		await new Promise((r) => setTimeout(r, 40));
		p.dispose();
		const result = await running;
		expect(result.ok).toBe(false);
		const atEnd = fs.writes;
		await settle();
		expect(fs.writes - atEnd).toBeLessThanOrEqual(1);
		expect(atEnd).toBeLessThan(400);
	});

	it('writes open files back before a disposed run answers', async () => {
		const mem = new MemoryFileSystem();
		const { p, out } = program(
			['Sub Main()', '  Open "a.txt" For Output As #1: Print #1, "kept"', '  Do: Loop', 'End Sub'],
			slow(mem),
			{ maxMillis: 5000 },
		);
		const running = p.run('Main');
		await settle();
		p.dispose();
		expect(await running).toMatchObject({ status: 'cancel' });
		expect(new TextDecoder().decode(mem.snapshot()['a.txt'])).toBe('kept\r\n');
		expect(out).toEqual([]);
	});
});

describe('files a host callback leaves open', () => {
	for (const ending of ['End', 'Err.Raise 5'])
		it(`are written back when the handler ends with ${ending}`, async () => {
			const mem = new MemoryFileSystem();
			const fs = slow(mem);
			const events = new EventHub();
			const button = hostClass<null>({
				name: 'Button',
				members: {},
				connect: (_, sink) => events.connect(sink),
			})(null);
			const p = createInterpreter({
				modules: [
					{
						name: 'Handlers',
						kind: 'class',
						source: [
							'Private WithEvents btn As Button',
							'Public Sub Attach(ByVal b As Object)',
							'    Set btn = b',
							'End Sub',
							'Private Sub btn_Click()',
							'    Open "one.txt" For Output As #1: Print #1, "1"',
							'    Open "two.txt" For Output As #2: Print #2, "2"',
							'    Open "three.txt" For Output As #3: Print #3, "3"',
							`    ${ending}`,
							'End Sub',
						].join('\r\n'),
					},
					{
						name: 'Module1',
						kind: 'standard',
						source: [
							'Private keep As Handlers',
							'Sub Setup()',
							'    Set keep = New Handlers',
							'    keep.Attach TheButton',
							'End Sub',
						].join('\r\n'),
					},
				],
				globals: { TheButton: button },
				session: { platform: browserPlatform({ files: fs }) },
			});
			expect((await p.run('Setup')).ok).toBe(true);
			// The host sees the files once its call into the handler has settled.
			await events.raise(button, 'Click', []).catch(() => undefined);
			expect(['one.txt', 'two.txt', 'three.txt'].map((f) => mem.readText(f))).toEqual([
				'1\r\n',
				'2\r\n',
				'3\r\n',
			]);
		});
});

/** A file system where `LONGFO~1` is another name of `longfoldername`, as an 8.3 short name is. */
function aliasing(inner: MemoryFileSystem): VbaFileSystem {
	const real = (p: VbaFilePath) =>
		p.map((n) => (n.toUpperCase() === 'LONGFO~1' ? 'longfoldername' : n));
	const id = (p: VbaFilePath) => real(p).join('\\').toLowerCase();
	return {
		writable: true,
		stat: (p): VbaFileStat | null => {
			const st = inner.stat(real(p));
			return st && { ...st, id: id(p) };
		},
		read: (p) => inner.read(real(p)),
		write: (p, d) => inner.write(real(p), d),
		list: (p) => inner.list(real(p)),
		remove: (p) => inner.remove(real(p)),
		makeDirectory: (p) => inner.makeDirectory(real(p)),
		removeDirectory: (p) => inner.removeDirectory(real(p)),
		rename: (a, b) => inner.rename(real(a), real(b)),
	};
}

describe('folders into themselves', () => {
	it('refuses to copy or move a folder into itself under another name', async () => {
		const mem = new MemoryFileSystem({ files: { 'longfoldername\\f.txt': 'x' } });
		const { p, out } = program(
			[
				'Sub Main()',
				'  Dim fso: Set fso = CreateObject("Scripting.FileSystemObject")',
				'  On Error Resume Next',
				'  fso.CopyFolder "LONGFO~1", "longfoldername\\sub": Debug.Print Err.Number: Err.Clear',
				'  fso.MoveFolder "LONGFO~1", "longfoldername\\sub": Debug.Print Err.Number: Err.Clear',
				'  Name "LONGFO~1" As "longfoldername\\sub": Debug.Print Err.Number: Err.Clear',
				'End Sub',
			],
			aliasing(mem),
		);
		await p.run('Main');
		expect(out).toEqual([' 70 ', ' 70 ', ' 75 ']);
		expect(Object.keys(mem.snapshot())).toEqual(['longfoldername\\f.txt']);
	});
});

describe('the open files budget', () => {
	it('holds what open files keep in memory to maxOpenBytes', async () => {
		const fs = new MemoryFileSystem({
			files: { 'big.txt': 'x'.repeat(3000) },
			limits: { maxOpenBytes: 4096 },
		});
		const { p, out } = program(
			[
				'Sub Main()',
				'  On Error Resume Next',
				'  Dim f As Long, s As String: s = String(1000, "y")',
				'  For f = 1 To 10',
				'    Open "f" & f & ".txt" For Output As #f',
				'    Print #f, s',
				'    If Err.Number <> 0 Then Debug.Print f; Err.Number: Exit For',
				'  Next',
				'  Close: Err.Clear',
				'  Open "big.txt" For Input As #1: Debug.Print Err.Number: Close',
				'  Open "a.txt" For Output As #1: Print #1, String(2000, "z")',
				'  Open "big.txt" For Input As #2: Debug.Print Err.Number',
				'End Sub',
			],
			fs,
		);
		await p.run('Main');
		expect(out).toEqual([' 5  61 ', ' 0 ', ' 7 ']);
	});
});
