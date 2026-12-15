import { expect, it } from 'vitest';
import { createInterpreter } from '../index';
import { DE_DE, FR_FR, vBool, vInt, type VbaLocale } from '../runtime/index';
import { BASIC_CONSTANTS, libraryEntry } from '../semantic/index';

async function run(expression: string, locale?: VbaLocale, basic = true) {
	const source = 'Option Explicit\nFunction Main()\n Main = ' + expression + '\nEnd Function';
	const program = createInterpreter({
		modules: [{ name: 'Probe', kind: 'standard', basic, source }],
		...(locale ? { session: { locale } } : {}),
	});
	try {
		return await program.run('Main');
	} finally {
		program.dispose();
	}
}

it.each([
	['CInt("  -12.65 kg")', -13],
	['CInt(Expression:="+1,2,,3.1m")', 123],
	['CInt("2d+3m")', 2000],
	['CInt("14E-1 m")', 1],
	['CInt("12EUR")', 12],
	['CInt("")', 0],
	['CInt("unavailable")', 0],
	['CInt("&HfF:")', 255],
	['CInt("&o17.")', 15],
	['CInt("&H000000001")', 0],
	['CInt("&H10G")', 0],
	['CInt("&O000000000001")', 0],
	['CInt("&O182")', 0],
	['CInt(DateSerial(1900,1,1))', 2],
	['CInt(CVErr(17))', 17],
	['CInt(String(10000,"0") & "13")', 13],
] as const)('recognises the Basic numeric prefix in %s', async (expression, expected) => {
	expect(await run(expression)).toMatchObject({ ok: true, value: vInt(expected) });
});

it('follows the host locale for grouped and fractional prefixes', async () => {
	expect(await run('CInt("1.234,8 EUR")', DE_DE)).toMatchObject({ ok: true, value: vInt(1235) });
	expect(await run('CInt("1\u202f234,8 EUR")', FR_FR)).toMatchObject({
		ok: true,
		value: vInt(1235),
	});
});

it('keeps integer overflow checks and qualified VBA syntax', async () => {
	for (const expr of ['CInt("32768 items")', 'CInt("1e9999999999999 m")', 'CInt("-32769")'])
		expect(await run(expr)).toMatchObject({ status: 'runtime', error: { number: 6 } });
	expect(await run('VBA.CInt("10 kg")')).toMatchObject({
		status: 'runtime',
		error: { number: 13 },
	});
	expect(await run('CInt("10 kg")', undefined, false)).toMatchObject({
		status: 'runtime',
		error: { number: 13 },
	});
});

it('resolves Basic VarType constants in plain Basic only', async () => {
	const expressions = [
		'Empty',
		'Null',
		'CInt(1)',
		'CLng(1)',
		'CSng(1)',
		'CDbl(1)',
		'CCur(1)',
		'DateSerial(2024,1,1)',
		'"sample"',
	];
	expect(BASIC_CONSTANTS).toHaveLength(expressions.length);
	for (const [index, entry] of BASIC_CONSTANTS.entries()) {
		expect(entry.value).toBe(index);
		expect(
			await run('VarType(' + expressions[index] + ') = ' + entry.name.toLowerCase()),
		).toMatchObject({ ok: true, value: vBool(true) });
		expect(libraryEntry(entry.name)).toBeUndefined();
	}
	expect(await run('V_STRING', undefined, false)).toMatchObject({ status: 'compile' });
});
