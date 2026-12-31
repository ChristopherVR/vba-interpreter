// Library functions given an object whose default member answers with a Promise.
import { expect, it } from 'vitest';
import { hostClass, vStr } from '../runtime/index';
import { createInterpreter } from './program';

async function run(body: string) {
	const out: string[] = [];
	let reads = 0;
	const cell = hostClass({
		name: 'Cell',
		defaultMember: 'Value',
		members: {
			Value: {
				get: async () => {
					reads++;
					await new Promise((resolve) => setTimeout(resolve, 1));
					return vStr('25.5');
				},
			},
		},
	})({});
	const missing = hostClass({
		name: 'Plain',
		defaultMember: 'Value',
		members: {
			Value: {
				params: ['Index'],
				required: 1,
				get: async () => vStr(''),
			},
		},
	})({});
	const r = await createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source: `Sub Main()\n${body}\nEnd Sub\n` }],
		globals: { Cell: { ...cell, async: true }, Plain: { ...missing, async: true } },
		session: { debug: { print: (line: string) => void out.push(line) } },
	}).run('Main');
	return { out, reads, error: r.error?.number };
}

it('reads the default member once for each argument that needs it', async () => {
	const { out, reads, error } = await run(
		'Debug.Print Len(Cell); CStr(Cell); Left("abcdef", Val(Cell) / 10); Int(Cell); Format(Cell, "0.00")',
	);
	expect(error).toBeUndefined();
	expect(out).toEqual([' 4 25.5abc 25 25.50']);
	expect(reads).toBe(5);
});

it('leaves the object to the functions that look at it or pass it on', async () => {
	const { out, reads, error } = await run(
		'Debug.Print TypeName(Cell); IsObject(Cell); TypeName(IIf(True, Cell, 1)); TypeName(Choose(1, Cell)); TypeName(Array(Cell)(0))',
	);
	expect(error).toBeUndefined();
	expect(out).toEqual(['CellTrueCellCellCell']);
	expect(reads).toBe(0);
});

it('inspects an object that has no value without arguments as the object', async () => {
	const { out, error } = await run(
		'Debug.Print IsNumeric(Cell); VarType(Cell); IsEmpty(Plain); VarType(Plain): Debug.Print Len(Plain)',
	);
	expect(out).toEqual(['True 8 False 9 ']);
	expect(error).toBe(450);
});

it('reads the conditions of IIf, Choose and Switch', async () => {
	const { out, error } = await run(
		'Debug.Print IIf(Cell, "y", "n"); Switch(Cell - 25.5, "a", Cell, "b"); IsNull(Choose(Cell, 1, 2))',
	);
	expect(error).toBeUndefined();
	expect(out).toEqual(['ybTrue']);
});

it('keeps the object CVar is given and reads its value where one is needed', async () => {
	const { out, reads, error } = await run(
		'Dim v, w\nDebug.Print TypeName(CVar(Cell))\nSet v = CVar(Cell)\nw = CVar(Cell)\nDebug.Print TypeName(v); TypeName(w); CVar(Cell) & "!"',
	);
	expect(error).toBeUndefined();
	expect(out).toEqual(['Cell', 'CellString25.5!']);
	expect(reads).toBe(2);
});
