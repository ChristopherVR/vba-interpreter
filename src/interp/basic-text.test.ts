import { describe, expect, it } from 'vitest';
import { createInterpreter } from '../index';
import { vInt, vLng, vStr } from '../runtime/index';

async function run(expression: string, header = '', maxStringLength?: number) {
	const source = header + '\nFunction Main()\n Main = ' + expression + '\nEnd Function';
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

describe.each(['', 'Option Compatible\nOption VBASupport 0'])('Basic search with %j', (header) => {
	it.each([
		['InStr("Invoice Total","total")', vInt(9)],
		['InStr(2,"aAa","a")', vInt(2)],
		['InStr(2,"aAa","a",0)', vInt(3)],
		['InStr(String2:="a",Start:=2,String1:="aAa",Compare:=1)', vInt(2)],
		['InStr("No","yes")', vInt(0)],
		['Replace("aBbC","b","X")', vStr('aXXC')],
		['Replace("aBbC","b","X",Compare:=True)', vStr('aXXC')],
		['Replace("aBbC","b","X",Compare:=False)', vStr('aBXC')],
		['Replace("aBbC","b","X",2,1,1)', vStr('XbC')],
		['Replace("aBbC","b","X",2,-1,0)', vStr('BXC')],
		['StrComp("West","west",0)', vInt(0)],
		['StrComp("West","west",1)', vInt(-1)],
		['StrComp(String2:="West",Compare:=1,String1:="west")', vInt(1)],
		['VBA.InStr("Abc","a")', vLng(0)],
		['VBA.Strings.Replace("aBbC","b","X")', vStr('aBXC')],
		['VBA.StrComp("West","west",0)', vInt(-1)],
	] as const)('resolves %s', async (expression, value) => {
		expect(await run(expression, header)).toMatchObject({ ok: true, value });
	});
});

it('keeps search defaults local across module calls', async () => {
	const shared = 'InStr("AB","a") & Replace("aB","b","X") & StrComp("A","a",0)';
	const program = createInterpreter({
		modules: [
			{
				name: 'Plain',
				kind: 'standard',
				basic: true,
				source: `Function Main()
 Main = ${shared} & "|" & Office.Probe()
End Function`,
			},
			{
				name: 'Office',
				kind: 'standard',
				source: `Function Probe()
 Probe = ${shared}
End Function`,
			},
		],
	});
	try {
		expect(await program.run('Main')).toMatchObject({ ok: true, value: vStr('1aX0|0aB-1') });
	} finally {
		program.dispose();
	}
});

it('respects a user procedure shadowing a Basic function', async () => {
	expect(
		await run('InStr("AB","a")', 'Function InStr(a,b)\n InStr=31\nEnd Function'),
	).toMatchObject({ ok: true, value: vInt(31) });
});

it('keeps large positions and checks optional arguments and output limits', async () => {
	expect(await run('InStr(Space(32767) & "A","a")')).toMatchObject({
		ok: true,
		value: vLng(32768),
	});
	expect(await run('InStr("AA","a",Compare:=1)')).toMatchObject({
		status: 'runtime',
		error: { number: 5 },
	});
	expect(await run('Replace("AaA","a","xxx")', '', 8)).toMatchObject({
		status: 'runtime',
		error: { number: 14 },
	});
});
