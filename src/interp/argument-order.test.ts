// The arguments of a call are converted to their parameters from left to right: the first one that
// does not convert is the error of the call. A late-bound call has error 13 for each of them.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

const OBJECT = 'Object without a default member: 438';
const NOTHING = 'Nothing: 91';

it.each([
	['ByVal x As Long, ByVal y As Integer', 'Vl n, c', 91],
	['ByVal x As Long, ByVal y As Integer', 'Vl c, n', 438],
	['ByVal x As Long, ByVal y As Integer', 'o.Vl n, c', 13],
	['ByVal x As Long, ByVal y As Integer', 'o.Vl c, n', 13],
	['x As Long, y As Integer', 'o.Vl n, c', 13],
	['x As Long, y As Integer', 'o.Vl v, c', 13],
	['x As Long, y As Integer', 'o.Vl c, n', 13],
])(`(%s) given %s raises %i (${NOTHING}, ${OBJECT})`, async (parameters, call, error) => {
	const vl = `Sub Vl(${parameters})\nEnd Sub`;
	const program = createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `${vl}\nSub Main()\nDim n As Object, c As Object, v, o\nSet v = Nothing\nSet c = New Plain: Set o = New Taker\n${call}\nEnd Sub`,
			},
			{ name: 'Plain', kind: 'class', source: 'Sub T()\nEnd Sub' },
			{ name: 'Taker', kind: 'class', source: vl },
		],
	});
	expect(program.diagnostics).toEqual([]);
	expect((await program.run('Main')).error?.number).toBe(error);
});
