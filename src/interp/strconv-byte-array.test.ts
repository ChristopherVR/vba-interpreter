import { expect, it } from 'vitest';
import { createInterpreter } from './program';

it('keeps all ANSI bytes when a VBA procedure converts a Byte array', async () => {
	const source = [
		'Function DecodeBytes() As String',
		'    Dim data(3 To 5) As Byte',
		'    data(3) = 65',
		'    data(4) = 128',
		'    DecodeBytes = StrConv(data, vbUnicode)',
		'End Function',
	].join('\r\n');
	const program = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source }],
	});
	expect(await program.run('DecodeBytes')).toMatchObject({
		ok: true,
		value: { vt: 8, v: 'A\u20ac\0' },
	});
});
