// DefType letters, the project's name as a qualifier, keyword elements and `VBA.Width`, as run.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import type { VbaObject } from '../runtime/index';
import { createInterpreter } from './program';

interface Setup {
	readonly modules?: readonly { name: string; kind: 'standard' | 'class'; source: string }[];
	readonly projectName?: string;
	readonly globals?: Record<string, VbaObject>;
	readonly globalObject?: VbaObject;
	readonly files?: MemoryFileSystem;
	readonly basic?: boolean;
}

async function run(source: string, setup: Setup = {}) {
	const lines: string[] = [];
	const { modules = [], projectName, globals, globalObject, files, basic = false } = setup;
	const p = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source, basic }, ...modules],
		session: {
			debug: { print: (l) => lines.push(l) },
			...(projectName ? { projectName } : {}),
			...(files ? { platform: browserPlatform({ files }) } : {}),
		},
		...(globals ? { globals } : {}),
		...(globalObject ? { globalObject } : {}),
	});
	const result = await p.run('T');
	const number = result.status === 'runtime' ? result.error?.number : undefined;
	return { lines, status: result.status, number, messages: p.diagnostics.map((d) => d.message) };
}
const print = async (source: string, setup?: Setup) => (await run(source, setup)).lines;

describe('DefType', () => {
	it('gives Object to variables, arguments and results', async () => {
		const source = `DefObj K
Dim k3
Function k4()
End Function
Sub U(k5, x)
Debug.Print TypeName(k5); TypeName(x)
End Sub
Sub T()
Dim k2, k6 As Long, k7$
Debug.Print TypeName(k1); TypeName(k2); TypeName(k3); TypeName(k4); k2 Is Nothing
Debug.Print TypeName(k6); TypeName(k7); TypeName(z)
U Nothing, 1
End Sub`;
		expect(await print(source)).toEqual([
			'NothingNothingNothingNothingTrue',
			'LongStringEmpty',
			'NothingInteger',
		]);
	});
	it('makes a Let to such a variable one to an object', async () => {
		expect(await run('DefObj O\nSub T()\no2 = 5\nEnd Sub')).toMatchObject({ number: 91 });
	});
	it('covers international letters with A-Z only', async () => {
		const names =
			'Dim \u00c5b, \u00e9, a\nDebug.Print TypeName(\u00c5b); TypeName(\u00e9); TypeName(a)';
		const source = (range: string) => `DefInt ${range}\nSub T()\n${names}\nEnd Sub`;
		expect(await print(source('A-Z'))).toEqual(['IntegerIntegerInteger']);
		expect(await print(source('A-Y'))).toEqual(['EmptyEmptyInteger']);
		expect(await print(source('A-Z'), { basic: true })).toEqual(['EmptyEmptyInteger']);
	});
});

describe('the project name as a qualifier', () => {
	const modules = [
		{
			name: 'Mod2',
			kind: 'standard' as const,
			source: 'Public Const V = 3\nPublic n As Long\nPublic Sub Bar(x)\nx = x + 1\nEnd Sub',
		},
		{ name: 'C', kind: 'class' as const, source: 'Public Function Hi()\nHi = "hi"\nEnd Function' },
	];
	it('names modules and their public members', async () => {
		const source = `Public own
Sub T()
Dim i, c As VBAProject.C
VBAProject.Mod2.Bar i
vbaproject.Bar i
VBAProject.Mod2.n = 7
own = "own"
Set c = New VBAProject.C
Debug.Print i; VBAProject.Mod2.V; VBAProject.n; VBAProject.own; VBAProject.Module1.own; c.Hi
End Sub`;
		expect(await print(source, { modules })).toEqual([' 2  3  7 ownownhi']);
	});
	it('follows the name the host gives', async () => {
		const source = 'Sub T()\nDebug.Print Reports.Mod2.V\nEnd Sub';
		expect(await print(source, { modules, projectName: 'Reports' })).toEqual([' 3 ']);
		expect((await run(source, { modules })).status).toBe('runtime');
	});
	it('reports a member the project does not have', async () => {
		expect((await run('Sub T()\nVBAProject.Zork\nEnd Sub')).messages).toEqual([
			'Method or data member not found: Zork',
		]);
	});
	it('gives way to a declaration, and is no name on its own', async () => {
		const source = `Private Type R
Mod2 As Long
End Type
Sub T()
Dim VBAProject As R
VBAProject.Mod2 = 4
Debug.Print VBAProject.Mod2
End Sub`;
		expect(await print(source, { modules })).toEqual([' 4 ']);
		expect(await print('Sub T()\nVBAProject = 5\nDebug.Print VBAProject\nEnd Sub')).toEqual([
			' 5 ',
		]);
	});
	it('reaches the host objects', async () => {
		const book: VbaObject = {
			typeName: 'Workbook',
			get: (name: string) => ({ vt: 8, v: `book ${name}` }),
		} as unknown as VbaObject;
		const source = 'Sub T()\nDebug.Print VBAProject.ThisWorkbook.Name\nEnd Sub';
		const direct = source.replace('VBAProject.', '');
		const globals = { ThisWorkbook: book };
		const expected = await run(direct, { globals });
		expect(expected.lines).toEqual(['book Name']);
		expect(await run(source, { globals })).toEqual(expected);
		const app = {
			typeName: 'Application',
			get: () => ({ vt: 9, v: book }),
		} as unknown as VbaObject;
		expect((await run(source, { globalObject: app })).lines).toEqual(expected.lines);
	});
});

describe('elements of a Type named with keywords', () => {
	it('hold their values', async () => {
		const source = `Private Type R
Type As Long
Next(2) As Long
End As String
Date As Date
End Type
Sub T()
Dim x As R
x.Type = 1: x.Next(2) = 5
With x
.End = "e"
.Date = #1/2/2020#
Debug.Print .Type; .Next(2); .End; Year(.Date)
End With
End Sub`;
		expect(await print(source)).toEqual([' 1  5 e 2020 ']);
	});
});

describe('VBA.Width', () => {
	it('sets the line width of a file', async () => {
		const files = new MemoryFileSystem({});
		const source = `Sub T()
Dim i, line, width
width = 5
Open "t.txt" For Output As #1
VBA.Width 1, width
For i = 0 To 9
Print #1, Chr(48 + i);
Next
Close #1
Open "t.txt" For Input As #1
Do Until EOF(1)
Line Input #1, line
Debug.Print line
Loop
End Sub`;
		expect(await print(source, { files })).toEqual(['01234', '56789']);
	});
	it('is no name of its own', async () => {
		expect((await run('Option Explicit\nSub T()\nWidth = 1\nEnd Sub')).messages).toEqual([
			'Variable not defined: Width',
		]);
	});
});
