import { expect, it } from 'vitest';
import { createInterpreter } from '../interp/program';
import { bindProgram } from './index';

const OPERANDS = ['s', 'i', 'b', 't', 'l', 'd'];
const OPERATORS = ['+', '-', '*', '/'];
const expressions = OPERATORS.flatMap((op) =>
	OPERANDS.flatMap((x) => [`s ${op} ${x}`, `${x} ${op} s`]),
);
const source = `Sub Main()
Dim s As Single, i As Integer, l As Long, b As Byte, d As Double, t As Boolean
s = 1: i = 3: l = 3: b = 3: d = 3: t = True
${expressions.map((e) => `Debug.Print TypeName(${e})`).join('\n')}
End Sub`;

it('gives arithmetic on a Single the static type its value has', async () => {
	const out: string[] = [];
	await createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: { debug: { print: (line: string) => void out.push(line) } },
	}).run('Main');
	const program = bindProgram([{ name: 'M', kind: 'standard', source }]);
	const main = program.module('M')!.groups.get('main')!.method!;
	const types: string[] = [];
	JSON.stringify(main.declaration.body, (_, node) => {
		if (node?.kind === 'Binary') {
			const t = program.typeOf(node);
			types.push(t.kind === 'scalar' ? t.name : t.kind);
		}
		return node;
	});
	expect(types).toEqual(out);
	expect(new Set(types)).toEqual(new Set(['Single', 'Double']));
});
