import { expect, it } from 'vitest';
import { probes } from '../runtime/office-capture/probes/binary-strings';
import { repr } from '../runtime/office-capture/probe';
import { createInterpreter } from './program';

// The runtime tests verify each expectation against Excel. Replay the same VBA here
// to include the binder, expression compiler, parameter conversions and storage cells.
it.each(probes)('preserves binary strings in $vba', async ({ vba, run }) => {
	const body = vba.startsWith('!') ? vba.slice(1) : 'v = ' + vba;
	const source = [
		'Function Main() As Variant',
		'Dim v As Variant',
		body,
		'Main = v',
		'End Function',
	].join('\r\n');
	const program = createInterpreter({ modules: [{ name: 'Module1', kind: 'standard', source }] });
	try {
		const result = await program.run('Main');
		const actual = result.error ? 'ERR:' + result.error.number : repr(() => result.value!);
		expect(actual).toBe(repr(run));
	} finally {
		program.dispose();
	}
});
