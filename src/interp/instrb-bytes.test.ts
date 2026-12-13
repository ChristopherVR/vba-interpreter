import { expect, it } from 'vitest';
import { createInterpreter } from './program';

async function evaluate(expression: string) {
	const result = await createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: `Function Main() As Variant\r\nMain = ${expression}\r\nEnd Function`,
			},
		],
	}).run('Main');
	if (result.error) return `ERR:${result.error.number}`;
	if (result.value?.vt === 1) return 'Null|';
	if (result.value?.vt === 3) return `Long|${result.value.v}`;
	return result.value;
}

// Captured on desktop Excel 16.0, with a 1-based byte start and return value.
it.each([
	['InStrB(2,"abc","a")', 'Long|0'],
	['InStrB(2,"abc","b")', 'Long|3'],
	['InStrB(4,"abc","b")', 'Long|0'],
	['InStrB(4,"abc","c")', 'Long|5'],
	['InStrB(6,"abc","c")', 'Long|0'],
	['InStrB(1,"abc",ChrW(&H6200))', 'Long|2'],
	['InStrB(2,"abc",ChrW(&H6200))', 'Long|2'],
	['InStrB(3,"abc",ChrW(&H6200))', 'Long|0'],
	['InStrB(1,"abc",ChrW(&H6200),1)', 'Long|2'],
	['InStrB(2,"abc","A",1)', 'Long|0'],
	['InStrB(2,"abc","",0)', 'Long|2'],
	['InStrB(8,"abc","",0)', 'Long|0'],
	['InStrB(2,"","",0)', 'Long|0'],
	['InStrB(0,"abc","",0)', 'ERR:5'],
	['InStrB(0,"abc","b",0)', 'ERR:5'],
	['InStrB(2,"aBc","BC",1)', 'Long|0'],
	['InStrB(2,"abc","abc",0)', 'Long|0'],
	['InStrB(2,"abc","abc",1)', 'Long|0'],
	['InStrB(4,"abc","c",1)', 'Long|5'],
	['InStrB(2,"aAa","a",1)', 'Long|5'],
	['InStrB("abc","A")', 'Long|0'],
	['InStrB(1,"abc","A",1)', 'Long|0'],
	['InStrB(1,"Aa","a",1)', 'Long|3'],
	['InStrB(2,"ab","",1)', 'Long|2'],
	['InStrB(4,"ab","",1)', 'Long|4'],
	['InStrB(5,"ab","",1)', 'Long|0'],
	['InStrB(1,"abc","a",4)', 'Long|1'],
	['InStrB(1,"abc","z",65536)', 'Long|0'],
	['InStrB(1,"abc","A",vbUseCompareOption)', 'Long|0'],
	['InStrB(1,Null,"x",4)', 'Null|'],
	['InStrB(1,Null,"x",Null)', 'ERR:94'],
	['InStrB(0,Null,"x",0)', 'Null|'],
	['InStrB(1,"","x",4)', 'Long|0'],
	['InStrB(1,"abc","a",Null)', 'ERR:94'],
	['InStrB(1,"abc","a",CVErr(5))', 'ERR:13'],
	['InStrB(1,"abc","a",2)', 'Long|1'],
])('matches Excel InStrB for %s', async (expression, expected) => {
	expect(await evaluate(expression)).toBe(expected);
});
