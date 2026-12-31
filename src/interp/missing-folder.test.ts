// The error of each file statement for a path whose folder, or whose file, is not there, as in Excel.
import { expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { createInterpreter } from './program';

const errorOf = async (statement: string): Promise<number> => {
	const vba = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source: `Sub Main()\nDim v\n${statement}\nEnd Sub` }],
		session: {
			platform: browserPlatform({ files: new MemoryFileSystem({ files: { 'here.txt': 'x' } }) }),
		},
	});
	return (await vba.run('M.Main', [])).error?.number ?? 0;
};

it.each([
	['Open "P" For Input As #1', 76, 53],
	['Open "P" For Binary Access Read As #1', 76, 53],
	['Open "P" For Output As #1', 76, 0],
	['Open "P" For Append As #1', 76, 0],
	['Kill "P"', 53, 53],
	['v = FileLen("P")', 76, 53],
	['v = GetAttr("P")', 76, 53],
	['v = FileDateTime("P")', 76, 53],
	['SetAttr "P", 0', 53, 53],
	['FileCopy "P", "copy.txt"', 76, 53],
	['Name "P" As "new.txt"', 53, 53],
])('%s', async (statement, folder, file) => {
	expect(await errorOf(statement.replace('P', 'none\\x.txt'))).toBe(folder);
	expect(await errorOf(statement.replace('P', 'none.txt'))).toBe(file);
});

it('tells a target folder that is not there', async () => {
	expect(await errorOf('FileCopy "here.txt", "none\\x.txt"')).toBe(76);
	expect(await errorOf('Name "here.txt" As "none\\x.txt"')).toBe(53);
});
