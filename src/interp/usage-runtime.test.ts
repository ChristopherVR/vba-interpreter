import { describe, expect, it } from 'vitest';
import type { SourceModuleInput } from '../semantic/index';
import { createInterpreter } from './program';

async function lines(body: string, more: SourceModuleInput[] = []): Promise<string[]> {
	const out: string[] = [];
	const program = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source: `Sub Main()\n${body}\nEnd Sub` }, ...more],
		session: { debug: { print: (text) => out.push(text.trim()) } },
	});
	const result = await program.run('Main');
	return [...out, ...(result.ok ? [] : [`error ${result.status} ${result.error?.number}`])];
}

const CLASSES: SourceModuleInput[] = [
	{ name: 'IFace', kind: 'class', source: 'Public Sub Go(): End Sub' },
	{
		name: 'D',
		kind: 'class',
		source: 'Implements IFace\nPrivate Sub IFace_Go(): Debug.Print "go": End Sub',
	},
];

describe('variables of a class', () => {
	it.each([
		'Dim x As Scripting.FileSystemObject',
		'Dim x As Scripting.Folder',
		'Dim x As ErrObject',
		'Dim x As RegExp',
	])('%s holds no other object', async (declaration) => {
		expect(await lines(`${declaration}: Set x = Nothing: Set x = New Collection`)).toEqual([
			'error runtime 13',
		]);
	});

	it('take their own class', async () => {
		expect(
			await lines(`Dim r As RegExp, e As ErrObject, f As Scripting.FileSystemObject
Set r = CreateObject("VBScript.RegExp"): Set e = Err: Set f = CreateObject("Scripting.FileSystemObject")
Debug.Print TypeName(e) & TypeName(f)`),
		).toEqual(['ErrObjectFileSystemObject']);
	});

	it('are checked for a ByRef parameter as for a ByVal one', async () => {
		const call = (setup: string): Promise<string[]> =>
			lines(`${setup}\nEnd Sub\nSub P(x As D): Debug.Print TypeName(x)`, CLASSES);
		expect(await call('Dim o As Object: Set o = New Collection: P o')).toEqual([
			'error runtime 13',
		]);
		expect(await call('Dim o As Object: Set o = New D: P o: Set o = Nothing: P o')).toEqual([
			'D',
			'Nothing',
		]);
		expect(await call('Dim i As IFace: Set i = New D: P i: Dim n As New D: P n')).toEqual([
			'D',
			'D',
		]);
	});

	it('reach an interface through a ByRef parameter', async () => {
		const body = 'Dim o As Object: Set o = New D: P o\nEnd Sub\nSub P(x As IFace): x.Go';
		expect(await lines(body, CLASSES)).toEqual(['go']);
	});
});

it('gives Empty for the value of a method that returns nothing', async () => {
	expect(
		await lines(`Dim a, d, c As Object: Set d = CreateObject("Scripting.Dictionary"): d.Add "a", 1
a = 5: a = d.RemoveAll: Debug.Print d.Count & TypeName(a)
Set c = New Collection: a = c.Add(1): Debug.Print c.Count & TypeName(a)`),
	).toEqual(['0Empty', '1Empty']);
});

it('qualifies the constants of a Scripting enumeration, and leaves its name to a variable', async () => {
	expect(
		await lines(`Dim f As New Scripting.FileSystemObject
Debug.Print IOMode.ForReading & Tristate.TristateTrue & Scripting.IOMode.ForWriting
CompareMethod = 7: Debug.Print CompareMethod`),
	).toEqual(['1-12', '7']);
});

it('assigns an indexed property that has no Property Get', async () => {
	expect(
		await lines(
			'P(1) = 5\nEnd Sub\nProperty Let P(i, v)\nDebug.Print i & v\nEnd Property\nSub Q()',
		),
	).toEqual(['15']);
});

it('places a named String1 after a positional Start', async () => {
	expect(await lines('Debug.Print InStr(1, String1:="abc", String2:="b")')).toEqual(['2']);
});
