// "Can't assign to an array": to assign one array to another, the array on the left side must be
// resizable and "the types of the array match". [MS-VBAL] 5.5.1.2.7 gives error 13 otherwise. An
// array variable therefore keeps the element type it was declared with.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

async function run(body: string) {
	const out: string[] = [];
	const source = `Private Type R\nL() As Variant\nN() As Long\nEnd Type\nSub Main()\nDim list() As Variant, l() As Long, v, r As R\nReDim l(1)\n${body}\nEnd Sub`;
	const program = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: { debug: { print: (line: string) => void out.push(line.trim()) } },
	});
	const r = await program.run('Main');
	return { out, error: r.error?.number ?? 0 };
}

it.each([
	['a Variant holding a Long array', 'v = l: list = v'],
	['a Long array', 'list = l'],
	['what Split returns', 'list = Split("a b")'],
	['a Long array, in a record', 'r.L = l'],
	['a Variant array, by a Long array', 'l = Array(1, 2)'],
])('refuses %s for an array of another type', async (_name, body) => {
	expect(await run(body)).toEqual({ out: [], error: 13 });
});

it('keeps the declared element type of an array after a refused assignment', async () => {
	const { out, error } = await run(
		'v = l\nOn Error Resume Next\nlist = v\nDebug.Print Err.Number\nErr.Clear\nlist = Array(1, "b")\nDebug.Print Err.Number; TypeName(list); list(1)',
	);
	expect(error).toBe(0);
	expect(out).toEqual(['13', '0 Variant()b']);
});

it('takes an array of the same type, and any array in a Variant', async () => {
	const { out, error } = await run(
		'l(1) = 4: r.N = l: v = l: l = v\nlist = Array(1, 2): r.L = list\nDebug.Print TypeName(v); l(1); r.N(1); r.L(1)',
	);
	expect(error).toBe(0);
	expect(out).toEqual(['Long() 4  4  2']);
});
