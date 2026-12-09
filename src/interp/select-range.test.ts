import { expect, it } from 'vitest';
import { createInterpreter } from './program';

const source = `
Option Explicit
Private seen As String

Private Function Bound(ByVal n As Long) As Long
    seen = seen & CStr(n)
    Bound = n
End Function

Public Function Main() As String
    Select Case 1
        Case Bound(2) To Bound(3)
            Main = "range"
        Case Else
            Main = "else"
    End Select
    Main = Main & "|" & seen
End Function
`;

it('evaluates both comparisons of a Case range from left to right', async () => {
	const program = createInterpreter({ modules: [{ name: 'Module1', kind: 'standard', source }] });
	expect(await program.run('Main')).toMatchObject({
		ok: true,
		value: { vt: 8, v: 'else|23' },
	});
});
