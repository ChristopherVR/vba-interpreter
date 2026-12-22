import { expect, it } from 'vitest';
import { createInterpreter } from './program';

it.each([
	['Dim a&(3): a&(1) = 5: Debug.Print a&(1)', '5'],
	['Dim s, t: s = "x": t = s&(1): Debug.Print t', 'x1'],
	['Debug.Print F&(3)', '3'],
])('reads the & of name&( by how the name is declared: %s', async (body, expected) => {
	const out: string[] = [];
	const program = createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `Declare Function Host& Lib "h" (ByVal n&)\nDim held&(2)\nPrivate Function F&(x)\nF = x\nEnd Function\nSub T()\n${body}\nEnd Sub`,
			},
		],
		session: { debug: { print: (line) => out.push(line.trim()) } },
	});
	const r = await program.run('T');
	expect(program.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
	expect(r.ok).toBe(true);
	expect(out).toEqual([expected]);
	program.dispose();
});
