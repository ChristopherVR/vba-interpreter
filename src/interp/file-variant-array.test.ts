// Arrays and Decimals held in Variants, through Put and Get.
import { describe, expect, it } from 'vitest';
import { browserPlatform, MemoryFileSystem } from '../browser/index';
import { createInterpreter } from './program';

async function run(body: string, files = new MemoryFileSystem()) {
	const p = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source: `Function Main() As String\n${body}\nEnd Function` },
		],
		session: { platform: browserPlatform({ files }) },
	});
	const r = await p.run('Main');
	return { r, bytes: files.snapshot()['t.bin'] };
}

describe('Variants that hold arrays or Decimals in files', () => {
	it('writes the VarType, the bounds and the elements, and reads them back', async () => {
		const { r, bytes } = await run(`Dim v, w, a(1 To 2) As Integer: a(1) = 7: a(2) = -1: v = a
Open "t.bin" For Binary As #1
Put #1, , v: Get #1, 1, w: Close #1
Main = TypeName(w) & LBound(w) & UBound(w) & w(1) & w(2)`);
		expect(r).toMatchObject({ value: { v: 'Integer()127-1' } });
		expect([...(bytes ?? [])]).toEqual([2, 32, 1, 0, 2, 0, 0, 0, 1, 0, 0, 0, 7, 0, 255, 255]);
	});

	it('nests, keeps strings and Decimals, and works in Random records', async () => {
		const { r } = await run(`Dim v, w
v = Array("ab", CDec("-79228162514264337593543950.335"), Array(1, Null), Empty)
Open "t.bin" For Random As #1 Len = 200
Put #1, 2, v: Get #1, 2, w: Close #1
Main = w(0) & "," & w(1) & "," & TypeName(w(1)) & "," & w(2)(0) & "," & TypeName(w(2)(1)) & "," & TypeName(w(3))`);
		expect(r).toMatchObject({
			value: { v: 'ab,-79228162514264337593543950.335,Decimal,1,Null,Empty' },
		});
	});

	it('refuses objects, and a file that claims more than it holds or nests too deep', async () => {
		expect(
			(await run('Dim v: v = Array(New Collection)\nOpen "t.bin" For Binary As #1\nPut #1, , v')).r,
		).toMatchObject({ error: { number: 13 } });
		const get = 'Dim v\nOpen "t.bin" For Binary As #1\nGet #1, , v';
		const load = (...bytes: number[]) =>
			new MemoryFileSystem({ files: { 't.bin': Uint8Array.from(bytes) } });
		expect((await run(get, load(12, 32, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0))).r).toMatchObject({
			error: { number: 62 },
		});
		expect((await run(get, load(9, 32, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0))).r).toMatchObject({
			error: { number: 458 },
		});
		const deep = Array.from({ length: 5000 }, () => [12, 32, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0]).flat();
		expect((await run(get, load(...deep, 0, 0))).r).toMatchObject({ error: { number: 28 } });
	});
});
