// Values against the range or type a declaration gives them: Date, Enum members, the elements of
// an array ReDim Preserve keeps, and what a host returns for a Declare. Also GetObject's new
// instances.
import { describe, expect, it } from 'vitest';
import type { Value } from '../runtime/index';
import { createInterpreter } from './program';

const run = async (body: string, head = '', declared?: Value) => {
	const out: string[] = [];
	const source = `${head}\nSub Main()\n${body}\nEnd Sub`.replace(/\n/g, '\r\n');
	const p = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: {
			debug: { print: (l: string) => void out.push(l.trim()) },
			...(declared ? { platform: { name: 'test', declares: { 'k!F': () => declared } } } : {}),
		},
	});
	expect(p.diagnostics).toEqual([]);
	const r = await p.run('Main');
	return { out, error: r.error?.number ?? 0 };
};

describe('a number assigned to a Date', () => {
	it.each([
		['a literal', 'd = 2958466'],
		['a Double variable', 'Dim x As Double\nx = -657435\nd = x'],
		['a Long in an array element', 'Dim r(1) As Date, n As Long\nn = 3000000\nr(0) = n'],
	])('raises 6 for %s out of range', async (_name, body) => {
		expect((await run(`Dim d As Date\n${body}`)).error).toBe(6);
	});
	it('raises 13 for one held in a Variant, as CDate does', async () => {
		expect((await run('Dim d As Date, v\nv = 2958466\nd = v')).error).toBe(13);
	});
	it('converts everything in range', async () => {
		const r = await run(
			'Dim d As Date, n As Long\nn = 40000\nd = n\nDebug.Print CDbl(d)\nd = 1.5\nDebug.Print CDbl(d)\nd = True\nDebug.Print CDbl(d)',
		);
		expect(r).toEqual({ out: ['40000', '1.5', '-1'], error: 0 });
	});
});

describe('Enum members', () => {
	it('raises Overflow for the member after 2147483647', async () => {
		const head = 'Enum Q\na = 2147483647\nb\nEnd Enum';
		expect((await run('Debug.Print b', head)).error).toBe(6);
		expect(await run('Debug.Print a', head)).toEqual({ out: ['2147483647'], error: 0 });
	});
	it('counts on from an expression', async () => {
		const head = 'Const K = 4\nEnum Q\na = K * 2\nb\nc = b + 5\nd\nEnd Enum';
		expect((await run('Debug.Print a; b; c; d', head)).out).toEqual(['8  9  14  15']);
	});
});

describe('ReDim Preserve of an array in a Variant', () => {
	it('raises 13 for another element type', async () => {
		const r = await run('Dim a\nReDim a(5) As Long\nReDim Preserve a(6) As String');
		expect(r.error).toBe(13);
	});
	it('takes the same type, no type, and any type without Preserve', async () => {
		const r = await run(
			'Dim a, b\nReDim a(5) As Long\nReDim Preserve a(6) As Long\nReDim Preserve a(7)\nDebug.Print UBound(a)\nReDim a(1) As String\nDebug.Print TypeName(a)',
		);
		expect(r).toEqual({ out: ['7', 'String()'], error: 0 });
	});
	it('raises 13 for a Variant that holds no array', async () => {
		expect((await run('Dim b\nReDim Preserve b(2) As Long')).error).toBe(13);
	});
});

describe('the result a host gives for a Declare', () => {
	const head = 'Declare PtrSafe Function F Lib "k" (ByVal a As Long) As Long';
	const call = (v: unknown) => run('Debug.Print F(1)', head, v as Value);
	it.each([
		[{ vt: 3, v: 1e20 }, 6],
		[{ vt: 3, v: NaN }, 13],
		[{ vt: 3, v: 1.5 }, 13],
		[{ vt: 3 }, 13],
		[{ vt: 5, v: 1e300 }, 6],
	])('refuses %j', async (v, error) => {
		expect((await call(v)).error).toBe(error);
	});
	it('takes a Long and converts another number', async () => {
		expect((await call({ vt: 3, v: 7 })).out).toEqual(['7']);
		expect((await call({ vt: 5, v: 7.5 })).out).toEqual(['8']);
	});
});

describe('GetObject without a platform', () => {
	it('makes a new object for a zero-length path', async () => {
		const r = await run(
			'Dim d\nSet d = GetObject("", "Scripting.Dictionary")\nDebug.Print TypeName(d)',
		);
		expect(r).toEqual({ out: ['Dictionary'], error: 0 });
	});
	it.each(['(, "Scripting.Dictionary")', '("a.xls")', '("")', '("", "Nope.Nope")'])(
		'raises 429 for GetObject%s',
		async (args) => {
			expect((await run(`Dim d\nSet d = GetObject${args}`)).error).toBe(429);
		},
	);
});
