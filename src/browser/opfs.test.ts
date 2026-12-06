// OpfsFileSystem against a small in-memory stand-in for the browser's handles, which follow the
// File System Access API's shapes: names are case-sensitive there, and not to a program.
import { describe, expect, it } from 'vitest';
import { createInterpreter } from '../interp/program';
import { browserPlatform } from './index';
import { OpfsFileSystem, type OpfsDirectoryHandle, type OpfsFileHandle } from './opfs';

class FakeFile implements OpfsFileHandle {
	readonly kind = 'file';
	data = new Uint8Array(0);
	modified = 0;
	constructor(readonly name: string) {}
	async getFile() {
		const data = this.data;
		return {
			size: data.length,
			lastModified: this.modified,
			arrayBuffer: async () => data.slice().buffer,
		};
	}
	async createWritable() {
		const chunks: Uint8Array[] = [];
		return {
			write: async (d: Uint8Array) => {
				chunks.push(d.slice());
			},
			close: async () => {
				const total = chunks.reduce((n, c) => n + c.length, 0);
				const out = new Uint8Array(total);
				let at = 0;
				for (const c of chunks) {
					out.set(c, at);
					at += c.length;
				}
				this.data = out;
				this.modified = Date.UTC(2024, 0, 2);
			},
		};
	}
}

class FakeFolder implements OpfsDirectoryHandle {
	readonly kind = 'directory';
	readonly entries = new Map<string, FakeFile | FakeFolder>();
	constructor(readonly name: string) {}
	async getDirectoryHandle(name: string, options?: { create?: boolean }) {
		const e = this.entries.get(name);
		if (e instanceof FakeFolder) return e;
		if (e || !options?.create) throw new DOMException('missing', 'NotFoundError');
		const f = new FakeFolder(name);
		this.entries.set(name, f);
		return f;
	}
	async getFileHandle(name: string, options?: { create?: boolean }) {
		const e = this.entries.get(name);
		if (e instanceof FakeFile) return e;
		if (e || !options?.create) throw new DOMException('missing', 'NotFoundError');
		const f = new FakeFile(name);
		this.entries.set(name, f);
		return f;
	}
	async removeEntry(name: string) {
		if (!this.entries.delete(name)) throw new DOMException('missing', 'NotFoundError');
	}
	async *values() {
		yield* this.entries.values();
	}
}

async function run(root: FakeFolder, lines: string[], writable = true) {
	const out: string[] = [];
	const p = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source: ['Sub Main()', ...lines, 'End Sub'].join('\r\n') },
		],
		session: {
			platform: browserPlatform({ files: new OpfsFileSystem(root, { writable }) }),
			debug: { print: (l) => out.push(l) },
		},
	});
	const result = await p.run('Main');
	return { result, out };
}

describe('OpfsFileSystem', () => {
	it('writes, lists, renames and reads files without case', async () => {
		const root = new FakeFolder('');
		const { result, out } = await run(root, [
			'  MkDir "Logs"',
			'  Open "logs\\Day1.txt" For Output As #1: Print #1, "one": Close #1',
			'  Name "LOGS\\day1.TXT" As "logs\\day2.txt"',
			'  Dim s As String',
			'  Open "logs\\DAY2.txt" For Input As #1: Line Input #1, s: Close #1',
			'  Debug.Print s; Dir("logs\\*.txt"); FileLen("logs\\day2.txt")',
		]);
		expect(result.ok).toBe(true);
		expect(out).toEqual(['oneday2.txt 5 ']);
		const logs = root.entries.get('Logs') as FakeFolder;
		expect([...logs.entries.keys()]).toEqual(['day2.txt']);
	});

	it('refuses changes when it is read-only, and paths that leave the root', async () => {
		const root = new FakeFolder('');
		const { out } = await run(
			root,
			[
				'  On Error Resume Next',
				'  Open "a.txt" For Output As #1: Debug.Print Err.Number: Err.Clear',
				'  MkDir "x": Debug.Print Err.Number: Err.Clear',
				'  Open "..\\a.txt" For Input As #1: Debug.Print Err.Number',
			],
			false,
		);
		expect(out).toEqual([' 75 ', ' 75 ', ' 76 ']);
		expect(root.entries.size).toBe(0);
	});
});
