import { describe, expect, it } from 'vitest';
import { createInterpreter } from '../index';
import { vDate, vStr } from '../runtime/index';
import { libraryEntry } from '../semantic/index';

async function run(expr: string, header = '', maxStringLength?: number) {
	const source = header + '\nOption Explicit\nFunction Main()\n Main = ' + expr + '\nEnd Function';
	const program = createInterpreter({
		modules: [{ name: 'Plain', kind: 'standard', basic: true, source }],
		limits: maxStringLength === undefined ? {} : { maxStringLength },
	});
	try {
		return await program.run('Main');
	} finally {
		program.dispose();
	}
}

describe.each(['', 'Option Compatible\nOption VBASupport 0'])(
	'plain Basic calendar with %j',
	(header) => {
		it.each([
			['DateSerial(0,1,1)', vDate(2)],
			['CDateToIso(DateSerial(24,2,29))', vStr('19240229')],
			['CDateToIso(VBA.DateSerial(24,2,29))', vStr('20240229')],
			['CDateToIso(DateSerial(Day:=31,Month:=12,Year:=99))', vStr('19991231')],
			['CDateToIso(DateSerial(2023,2,29))', vStr('20230301')],
			['CDateFromIso("18991230")', vDate(0)],
			['CDateFromIso(String:="1900-01-01")', vDate(2)],
			['CDateToIso(Number:=-1)', vStr('18991229')],
			['CDateToIso(CDateFromIso("0100-01-01"))', vStr('01000101')],
			['CDateToIso(CDateFromIso("15821010"))', vStr('15821010')],
			['CDateToIso(CDateFromIso("2000-02-29"))', vStr('20000229')],
			['CDateToIso(CDateFromIso("99991231"))', vStr('99991231')],
		] as const)('converts %s', async (expr, value) => {
			expect(await run(expr, header)).toMatchObject({ ok: true, value });
		});
	},
);

it.each([
	'DateSerial(2024,13,1)',
	'DateSerial(2024,1,0)',
	'DateSerial(2024,1,32)',
	'CDateFromIso("19000229")',
	'CDateFromIso("2023-02-29")',
	'CDateFromIso("20240431")',
	'CDateFromIso("2023-0802")',
	'CDateFromIso("2023/08/02")',
	'CDateFromIso("00000101")',
	'CDateFromIso("100000101")',
	'CDateFromIso("00100101")',
	'CDateToIso(2958466)',
	'CDateToIso(-657435)',
])('rejects malformed or unsupported dates in %s', async (expr) => {
	expect(await run(expr)).toMatchObject({ status: 'runtime', error: { number: 5 } });
});

it('respects the result length limit and keeps Basic-only names out of VBA', async () => {
	expect(await run('CDateToIso(2)', '', 7)).toMatchObject({
		status: 'runtime',
		error: { number: 14 },
	});
	expect(libraryEntry('CDateFromIso')).toBeUndefined();
	expect(libraryEntry('CDateToIso')).toBeUndefined();
	expect(libraryEntry('DateSerial')).toMatchObject({ runtime: 'dateSerial' });
});
