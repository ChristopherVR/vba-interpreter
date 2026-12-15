import { describe, expect, it } from 'vitest';
import { hostClass, vLng, VbaRuntimeError } from '../runtime/index';
import { createInterpreter, type InterpreterOptions } from './program';

function project(
	body: string,
	declarations = '',
	extra: InterpreterOptions['modules'] = [],
	options: Partial<InterpreterOptions> = {},
) {
	const output: string[] = [];
	const program = createInterpreter({
		...options,
		modules: [
			{
				name: 'State',
				kind: 'standard',
				source: `Option Explicit
Public counter As Long
Public items(1 To 2) As Long
${declarations}
Public Sub Bump(ByRef n As Long)
 n = n + 1
End Sub
Public Sub AddFive(ByRef a() As Long)
 a(1)=a(1)+5
End Sub`,
			},
			{
				name: 'Arithmetic',
				kind: 'standard',
				source: 'Option Explicit\nPublic Sub Main()\n' + body + '\nEnd Sub',
			},
			...extra,
		],
		session: { debug: { print: (text) => output.push(text.trim()) } },
	});
	return { program, output };
}

describe('ByRef with module-qualified storage', () => {
	it('matches the desktop Excel qualified, imported and parenthesized sequence', async () => {
		const { program, output } = project(`State.counter = 1
State.Bump State.counter
Debug.Print State.counter
State.Bump counter
Debug.Print State.counter
State.Bump (State.counter)
Debug.Print State.counter`);
		expect(await program.run('Arithmetic.Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['2', '3', '3']);
	});

	it('distinguishes a local, a qualified variable, named arguments and a ByVal copy', async () => {
		const { program, output } = project(
			`Dim counter As Long
counter=10
Call State.Bump(State.counter)
State.Bump n:=State.counter
Call State.Bump((State.counter))
State.CopyOnly State.counter
State.Bump counter
Debug.Print counter
Debug.Print State.counter`,
			'Public Sub CopyOnly(ByVal n As Long)\nn = 100\nEnd Sub',
		);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['11', '2']);
	});

	it('preserves aliasing when two parameters refer to one module variable', async () => {
		const { program, output } = project(
			'State.Both State.counter, counter\nDebug.Print State.counter',
			'Sub Both(ByRef a As Long, ByRef b As Long)\na=5\nb=b+a\nEnd Sub',
		);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['10']);
	});

	it('passes qualified typed arrays with and without empty subscripts and writes indexed elements in place', async () => {
		const { program, output } = project(`State.Bump State.items(1)
Debug.Print State.items(1)
State.AddFive State.items
Debug.Print State.items(1)
State.AddFive State.items()
State.Bump (State.items(1))
Debug.Print State.items(1)
Debug.Print State.items(2)`);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['1', '6', '11', '0']);
	});

	it('aliases qualified record fields and preserves module and array references in late-bound calls', async () => {
		const { program, output } = project(
			`Dim worker As Object
Set worker=New WorkerClass
worker.Bump State.counter
worker.Bump State.items(1)
worker.AddFive State.items()
State.Bump State.record.count
Debug.Print State.counter
Debug.Print State.items(1)
Debug.Print State.record.count`,
			'Public Type Info\ncount As Long\nEnd Type\nPublic record As Info',
			[
				{
					kind: 'class',
					name: 'WorkerClass',
					source:
						'Public Sub Bump(ByRef n As Long)\nn=n+1\nEnd Sub\nPublic Sub AddFive(ByRef a() As Long)\na(1)=a(1)+5\nEnd Sub',
				},
			],
		);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['1', '6', '1']);
	});

	it('initializes the selected form before lending a public variable reference', async () => {
		const { program, output } = project(
			'State.Bump Details.counter\nDebug.Print Details.counter',
			'',
			[
				{
					kind: 'document',
					name: 'Details',
					source: 'Public counter As Long\nPrivate Sub UserForm_Initialize()\ncounter=10\nEnd Sub',
				},
			],
			{
				documentObjects: { Details: hostClass({ name: 'UserForm', members: {} })(null) },
				lazyUserForms: ['Details'],
			},
		);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['11']);
	});

	it('reports a type mismatch before running and permits coercion when the caller explicitly makes a copy', async () => {
		const declaration = 'Public small As Integer';
		const direct = project('Debug.Print "early"\nState.Bump State.small', declaration);
		expect(await direct.program.run('Main')).toMatchObject({ status: 'compile' });
		expect(direct.output).toEqual([]);
		const copy = project(
			'State.small=3\nState.Bump (State.small)\nDebug.Print State.small',
			declaration,
		);
		expect(await copy.program.run('Main')).toMatchObject({ ok: true });
		expect(copy.output).toEqual(['3']);
	});

	it('checks indexes before entering the callee and allows the caller to trap invalid references', async () => {
		const { program, output } = project(
			'On Error Resume Next\nState.Bump State.items(3)\nDebug.Print Err.Number\nDebug.Print State.items(1)',
		);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['9', '0']);
	});

	it('resolves asynchronous object subscripts exactly once per position on references, reads and stores', async () => {
		const calls: number[] = [];
		const index = hostClass<number>({
			name: 'IndexProvider',
			defaultMember: 'Value',
			members: {
				Value: {
					get: async (n) => {
						if (calls.length >= 6) throw new VbaRuntimeError(5);
						calls.push(n);
						return vLng(n);
					},
				},
			},
		});
		const { program, output } = project(
			`State.Bump State.grid(FirstIndex, SecondIndex)
Debug.Print State.grid(FirstIndex, SecondIndex)
State.items(FirstIndex) = 4
Debug.Print State.items(FirstIndex)`,
			'Public grid(1 To 2, 1 To 2) As Long',
			[],
			{ globals: { FirstIndex: index(1), SecondIndex: index(2) } },
		);
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(output).toEqual(['1', '4']);
		expect(calls).toEqual([1, 2, 1, 2, 1, 1]);
	});
});
