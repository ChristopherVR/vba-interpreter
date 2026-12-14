// Boundary checks run as real VBA modules, including typed assignment and error
// handling. Captured with desktop Excel 16.0 through the Office probe harness.
import { describe, expect, it } from 'vitest';
import { vDbl, vInt, vLng } from '../runtime/index';
import { createInterpreter } from './program';

function run(body: string) {
	const source = ['Function Main() As Variant', body, 'End Function'].join('\r\n');
	const p = createInterpreter({ modules: [{ kind: 'standard', name: 'Numbers', source }] });
	return p.run('Main');
}

describe('Double constant expressions', () => {
	it.each([
		['Second(CDate(0.5 / 86400 + 10 / 86400))', vInt(10)],
		['(0.1# + 0.2#) - 0.3#', vDbl(2 ** -55)],
		['(1# / 10# + 2# / 10#) - 3# / 10#', vDbl(0)],
		['(1# + 1# / 9007199254740992#) - 1#', vDbl(2 ** -53)],
		['(9223372036854775808# + 1#) - 9223372036854775808#', vDbl(1)],
		['(18446744073709551616# + 1#) - 18446744073709551616#', vDbl(0)],
		['CDbl("0E308")', vDbl(2 ** -767)],
	])('evaluates %s', async (expression, value) => {
		expect(await run(`Main = ${expression}`)).toMatchObject({ ok: true, value });
	});

	it('rounds each term stored into a Double before the addition', async () => {
		const result = await run(
			'Dim a As Double, b As Double: a = 0.5 / 86400: b = 10 / 86400: Main = Second(CDate(a + b))',
		);
		expect(result).toMatchObject({ ok: true, value: vInt(11) });
	});

	it.each([
		['32767 + 1 + 0#', 6],
		['1# / 0#', 11],
		['0# / 0#', 6],
		['1E308 * 10#', 6],
	])('leaves runtime errors trappable for %s', async (expression, number) => {
		const result = await run(`On Error Resume Next: Main = ${expression}: Main = Err.Number`);
		expect(result).toMatchObject({ ok: true, value: vLng(number) });
	});
});
