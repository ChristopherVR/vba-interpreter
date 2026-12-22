import { expect, it } from 'vitest';
import { vStr } from '../runtime/index';
import { createInterpreter } from './program';

async function run(body: string) {
	const out: string[] = [];
	const program = createInterpreter({
		modules: [
			{ name: 'Main', kind: 'standard', source: `Sub T()\n${body}\nEnd Sub` },
			{ name: 'FormA', kind: 'form', source: 'Public Tag As String' },
			{ name: 'FormB', kind: 'form', source: '' },
		],
		session: { debug: { print: (line) => out.push(line.trim()) } },
	});
	try {
		const r = await program.run('T');
		return { out, error: r.error?.number };
	} finally {
		program.dispose();
	}
}

it('lists the loaded forms in order, from 0', async () => {
	expect(
		await run(`Debug.Print UserForms.Count
Load FormB: Load FormA: FormA.Tag = "x"
Debug.Print UserForms.Count; TypeName(UserForms(0)); UserForms.Item(1).Tag
Dim f As Object
For Each f In UserForms: Debug.Print TypeName(f): Next
Unload FormB
Debug.Print UserForms.Count; TypeName(UserForms(0))
Unload UserForms(0)
Debug.Print UserForms.Count`),
	).toEqual({
		out: ['0', '2 FormBx', 'FormB', 'FormA', '1 FormA', '0'],
		error: undefined,
	});
});

it('adds an instance by the name of its module', async () => {
	expect(
		await run(`Dim f As Object: Set f = UserForms.Add("forma")
f.Tag = "new"
Debug.Print UserForms.Count; UserForms(0).Tag; FormA.Tag; UserForms.Count
Set f = Nothing
Debug.Print UserForms.Count`),
	).toEqual({ out: ['1 new 2', '1'], error: undefined });
	expect((await run('UserForms.Add "Nope"')).error).toBe(424);
	expect((await run('Debug.Print TypeName(UserForms(0))')).error).toBe(9);
});

it('leaves a global of the host, and a name the project declares, alone', async () => {
	expect((await run('Dim UserForms: UserForms = 3: Debug.Print UserForms')).out).toEqual(['3']);
	const program = createInterpreter({
		modules: [
			{
				name: 'Main',
				kind: 'standard',
				source: 'Function T()\nT = TypeName(UserForms)\nEnd Function',
			},
			{ name: 'FormA', kind: 'form', source: '' },
		],
		globals: {
			UserForms: {
				typeName: () => 'HostForms',
				get: () => vStr(''),
				let: () => {},
				set: () => {},
				call: () => vStr(''),
			},
		},
	});
	expect((await program.run('T')).value).toEqual(vStr('HostForms'));
	program.dispose();
});
