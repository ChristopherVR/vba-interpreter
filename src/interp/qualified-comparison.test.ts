import { expect, it } from 'vitest';
import { createInterpreter } from './program';

it('keeps constant comparison rules when a constant is explicitly qualified', async () => {
	const modules = [
		{
			name: 'Rates',
			kind: 'standard',
			source: 'Public Const Limit As Long = 5\nPublic Cap As Long',
		},
		{
			name: 'Module1',
			kind: 'standard',
			source: `Option Explicit
Function Main() As String
    Dim subject As Variant
    subject = "not numeric"
    Main = CStr(subject > Limit) & "|" & CStr(subject > Rates.Limit) & "|" & CStr(subject > VBA.Constants.vbObjectError)
    On Error Resume Next
    Dim ignored As Boolean
    ignored = (subject > Rates.Cap)
    Main = Main & "|" & CStr(Err.Number)
End Function`,
		},
	] as const;
	const outcome = await createInterpreter({ modules: [...modules] }).run('Main');
	expect(outcome.status).not.toBe('compile');
	expect(outcome).toMatchObject({
		ok: true,
		value: { vt: 8, v: 'True|True|True|13' },
	});
});
