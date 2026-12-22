import { describe, expect, it } from 'vitest';
import type { VbaSourceModule } from '../exec/index';
import { createInterpreter } from '../index';

async function printed(source: string, ...classes: [string, string][]): Promise<string[]> {
	const out: string[] = [];
	const modules: VbaSourceModule[] = [
		{ name: 'M', kind: 'standard', source: source.replaceAll('\n', '\r\n') },
		...classes.map(([name, text]) => ({
			name,
			kind: 'class' as const,
			source: text.replaceAll('\n', '\r\n'),
		})),
	];
	const program = createInterpreter({
		modules,
		session: { debug: { print: (line: string) => out.push(line) } },
	});
	const result = await program.run('T');
	expect(program.diagnostics).toEqual([]);
	expect(result).toMatchObject({ ok: true });
	return out.map((line) => line.trim());
}

describe('Type members declared As New', () => {
	const TYPE = 'Type R\nc As New Collection\nd(2) As New Collection\ne As Collection\nEnd Type\n';

	it('create their object when they are used', async () => {
		expect(
			await printed(
				`${TYPE}Sub T()\nDim r As R\nDebug.Print r.c Is Nothing; r.e Is Nothing\nr.c.Add 1\nr.d(1).Add 1\nr.d(1).Add 2\nDebug.Print r.c.Count; r.d(1).Count; r.d(2).Count\nSet r.c = Nothing\nDebug.Print r.c.Count\nWith r\n.c.Add 5\nDebug.Print .c(1)\nEnd With\nEnd Sub`,
			),
		).toEqual(['FalseTrue', '1  2  0', '0', '5']);
	});

	it('are separate in each record, and shared by a copy once created', async () => {
		expect(
			await printed(
				`${TYPE}Sub T()\nDim a(1) As R, b As R\na(0).c.Add 1\nb = a(0)\nb.c.Add 2\nDebug.Print a(0).c.Count; a(1).c.Count\nEnd Sub`,
			),
		).toEqual(['2  0']);
	});
});

describe('Property Let with a ParamArray before the value', () => {
	const LET =
		'Property Let P(k, ParamArray a(), v)\ns = s & k & "," & UBound(a) & "=" & v & ";"\nEnd Property\n';

	it('takes the arguments and the value, also of an object', async () => {
		expect(
			await printed(
				`Public s\n${LET}Sub T()\nP(1) = 5\nP(1, 2, 3) = 6\nDebug.Print s\nDim c As New C, o As Object\nSet o = c\nc.P(1, 2) = 7\no.P(1) = 8\no.P(1, 2, 3) = 9\nDebug.Print c.s\nEnd Sub`,
				['C', `Public s\n${LET}`],
			),
		).toEqual(['1,-1=5;1,1=6;', '1,0=7;1,-1=8;1,1=9;']);
	});

	it('writes to a property without a Get by its other parameters', async () => {
		expect(
			await printed(
				'Property Let Q(k, v)\nDebug.Print k; v\nEnd Property\nSub T()\nQ(1) = 5\nEnd Sub',
			),
		).toEqual(['1  5']);
	});
});
