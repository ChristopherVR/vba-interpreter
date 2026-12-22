// The declared result type of a library function drives static typing: it must be the subtype the
// function returns.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

it('VarType is a Long, as Excel reports it', async () => {
	const out: string[] = [];
	const source = `Function Kind(x) As String
Kind = TypeName(x)
End Function
Sub Main()
Debug.Print Kind(VarType(1)); VarType("a") * 20000
End Sub`;
	const r = await createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: { debug: { print: (line: string) => void out.push(line) } },
	}).run('Main');
	expect(r.error).toBeUndefined();
	expect(out).toEqual(['Long 160000 ']);
});
