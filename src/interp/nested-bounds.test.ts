// Projects made to grow: nested values that double, record types that multiply, chains of
// constants and Enum members, thousands of procedures and Type declarations. Each ends within its
// limits with a typed error, and nothing is thrown out of createInterpreter.
import { describe, expect, it } from 'vitest';
import type { VbaExecLimits, VbaSourceModule } from '../exec/index';
import { checkFixedLength } from '../runtime/index';
import { createInterpreter } from './program';

const standard = (source: string, name = 'M'): VbaSourceModule => ({
	name,
	kind: 'standard',
	source: source.replace(/\r?\n/g, '\r\n'),
});
const make = (source: string, limits: Partial<VbaExecLimits> = {}) =>
	createInterpreter({ modules: [standard(source)], limits });
const lines = (n: number, f: (i: number) => string): string =>
	Array.from({ length: n }, (_, i) => f(i)).join('\n');

describe('nested values', () => {
	it.each([
		['Array(a, a)', 'Dim a, i\na = 1\nFor i = 1 To 60\na = Array(a, a)\nNext'],
		[
			'elements that hold the array',
			'Dim a(1 To 1000), j, k\nFor k = 1 To 9\nFor j = 1 To 1000\na(j) = a\nNext\nNext',
		],
	])('stops %s at the time limit', async (_name, body) => {
		const started = Date.now();
		const r = await make(`Sub Main()\n${body}\nEnd Sub`, { maxMillis: 200 }).run('Main');
		expect(r).toMatchObject({ ok: false, status: 'limit' });
		expect(Date.now() - started).toBeLessThan(5_000);
	});
	it('raises 7 at the nested element limit, which On Error can trap', async () => {
		const r = await make(
			'Function Main()\nDim a, i\nOn Error GoTo H\na = 1\nFor i = 1 To 60\na = Array(a, a)\nNext\nH: Main = Err.Number\nEnd Function',
			{ maxNestedElements: 100_000 },
		).run('Main');
		expect(r.value).toEqual({ vt: 3, v: 7 });
	});
	it('releases Collections nested 20,000 deep', async () => {
		const r = await make(
			'Function Main()\nDim c As Collection, n As Collection, i\nFor i = 1 To 20000\nSet n = New Collection: n.Add c: Set c = n\nNext\nSet n = Nothing\nSet c = Nothing\nMain = "ok"\nEnd Function',
		).run('Main');
		expect(r.value).toMatchObject({ v: 'ok' });
	});
});

describe('record types', () => {
	it('refuses a type whose nested arrays multiply', async () => {
		const types = lines(
			5,
			(i) => `Private Type R${i}\nx(1 To 1000) As ${i ? `R${i - 1}` : 'Long'}\nEnd Type`,
		);
		const run = (body: string) => make(`${types}\nSub Main()\n${body}\nEnd Sub`).run('Main');
		expect((await run('Dim a As R4')).error?.number).toBe(7);
		expect((await run('Dim a() As R1\nReDim a(1 To 4000)')).error?.number).toBe(7);
		expect((await run('Dim a As R1')).ok).toBe(true);
	});
	it('refuses a type whose fields double', async () => {
		const types = lines(31, (i) =>
			i
				? `Private Type R${i}\na As R${i - 1}\nb As R${i - 1}\nEnd Type`
				: 'Private Type R0\na As Long\nEnd Type',
		);
		const r = await make(`${types}\nSub Main()\nDim a As R30\nEnd Sub`).run('Main');
		expect(r.error?.number).toBe(7);
	});
	it('still holds a million small records', async () => {
		const r = await make(
			'Private Type R\na As Long\nb As Long\nc As String\nd As Double\nEnd Type\nSub Main()\nDim x(1 To 1000000) As R\nx(5).a = 1\nEnd Sub',
		).run('Main');
		expect(r.ok).toBe(true);
	}, 20_000);
	it('binds 20,000 Type declarations in linear time', () => {
		const types = lines(
			20_000,
			(i) => `Private Type R${i}\na As ${i ? `R${i - 1}` : 'Long'}\nEnd Type`,
		);
		const started = Date.now();
		make(types);
		expect(Date.now() - started).toBeLessThan(5_000);
	}, 20_000);
	it.each([
		['itself', 'Private Type R\na(3) As R\nEnd Type'],
		[
			'a chain',
			lines(
				2000,
				(i) => `Private Type R${i || ''}\na As ${i < 1999 ? `R${i + 1}` : 'Long'}\nEnd Type`,
			),
		],
	])('does not recurse without bound through %s', async (_name, types) => {
		const p = make(`${types}\nSub Main()\nDim x As R\nEnd Sub`);
		expect((await p.run('Main')).ok).toBe(false);
	});
});

describe('String * n', () => {
	it.each([
		['0 - 1', -1],
		['0 * 1', 0],
		['65527', 65_527],
		['2000000000', 2_000_000_000],
	])('refuses a length of %s, also when it is first known at run time', async (n, length) => {
		const p = make(`Const N = ${n}\nSub Main()\nDim f As String * N\nEnd Sub`);
		expect((await p.run('Main')).status).toBe('compile');
		expect(() => checkFixedLength(length)).toThrow(expect.objectContaining({ number: 5 }));
	});
	it('takes the longest length there is', async () => {
		const p = make('Function Main()\nDim f As String * 65526\nMain = Len(f)\nEnd Function');
		expect((await p.run('Main')).value).toEqual({ vt: 3, v: 65_526 });
	});
});

describe('chains of declared values', () => {
	it('evaluates 30,000 constants that each use the next', async () => {
		const n = 30_000;
		const p = make(
			`${lines(n, (i) => `Const c${i} = ${i + 1 < n ? `c${i + 1} + 1` : '1'}`)}\nFunction Main()\nMain = c0\nEnd Function`,
		);
		expect((await p.run('Main')).value).toMatchObject({ v: n });
	}, 20_000);
	it('evaluates the last of 30,000 Enum members', async () => {
		const p = make(
			`Enum E\n${lines(30_000, (i) => `m${i}`)}\nEnd Enum\nFunction Main()\nMain = m29999\nEnd Function`,
		);
		expect((await p.run('Main')).value).toEqual({ vt: 3, v: 29_999 });
	}, 20_000);
	it('ends a cycle of constants', async () => {
		const p = make('Const a = b\nConst b = c\nConst c = a\nSub Main()\nDebug.Print a\nEnd Sub');
		expect((await p.run('Main')).ok).toBe(false);
	});
});

describe('procedures()', () => {
	it('lists 20,000 procedures in linear time', () => {
		const p = make(lines(20_000, (i) => `Sub P${i}()\nEnd Sub`));
		const started = Date.now();
		expect(p.procedures()).toHaveLength(20_000);
		expect(Date.now() - started).toBeLessThan(3_000);
	}, 20_000);
	it('says of a long chain of calls which can run, with another module broken', async () => {
		const n = 5_000;
		const p = createInterpreter({
			modules: [
				standard('Sub Bad()\nExit Do\nEnd Sub', 'B'),
				standard(
					`${lines(n, (i) => `Sub P${i}()\n${i + 1 < n ? `P${i + 1}` : ''}\nEnd Sub`)}\nSub Uses()\nBad\nEnd Sub\nSub Deep()\nUses\nEnd Sub\nSub Loop1()\nLoop2\nEnd Sub\nSub Loop2()\nLoop1\nEnd Sub`,
				),
			],
		});
		const started = Date.now();
		const blocked = p.procedures().filter((x) => !x.canRun);
		expect(Date.now() - started).toBeLessThan(3_000);
		expect(blocked.map((x) => x.name)).toEqual(['Bad', 'Uses', 'Deep']);
		expect((await p.run('Deep')).status).toBe('compile');
	}, 20_000);
});
