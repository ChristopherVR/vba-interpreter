// Where the arithmetic of whole numbers overflows, as desktop Excel was seen to do it: constants
// without a type and library functions have a type, unless a Variant is among the arguments.
import { expect, it } from 'vitest';
import { browserPlatform, MemoryFileSystem } from '../browser/index';
import { createInterpreter } from './program';

const HEAD = `Const W = 640
Const H = 480
Const KI = 300
Const KB = True
Const KC = 3 * 100
Const KQ = -300
Const KU = &H7FFF
Const KN = (300)
Const KH2 = KC
Const KL = 100000
Const KMIN = -32768
Const KT = "c"
Enum E
    ET = 3
End Enum
Const KE = ET
Sub Main()
    Dim v As Variant, s As String, c As New Collection, co As Collection, ob As Object
    Dim iv As Integer, lv As Long, bv As Byte, vs As Variant, v1 As Variant, sg As Single
    s = "abc": vs = "abc": v1 = 1: iv = 300: lv = 300: bv = 200: sg = 300
    c.Add "abc": c.Add 2: Set co = c: Set ob = c
    On Error Resume Next
`;

async function results(expressions: readonly string[]): Promise<readonly string[]> {
	const out: string[] = [];
	const lines = expressions.map(
		(e) => `    v = Empty: v = ${e}: Debug.Print CStr(Err.Number) & TypeName(v): Err.Clear\n`,
	);
	const run = await createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source: `${HEAD}${lines.join('')}End Sub\n` }],
		session: {
			platform: browserPlatform({ files: new MemoryFileSystem() }),
			debug: { print: (line: string) => void out.push(line) },
		},
	}).run('Main');
	expect(run.error).toBeUndefined();
	return expressions.map((e, i) => `${e} -> ${out[i]}`);
}

const OVERFLOWS = [
	...['W * H', 'KI * iv', 'KI Mod 301 * 200', '(KI And 511) * 200', 'Not KI * 200', 'KI * bv'],
	...['KI * lv * 100000', 'KB - 32767 - 5', 'KC * 200', 'KQ * 200', 'KU + 32767', 'KN * 200'],
	...['M.KI * 200', 'KH2 * 200', 'KE * 1000000000', 'KI * KI / 2', 'KI & KI * 200', 'KL * KL'],
	...['iv * KI + v1', 'KI * KB * 200', 'Fix(KI) * 200', 'Abs(KI) * 200', 'vbKeyA * 1000'],
	...['InStr(1, s, "c", 1) * 1000000000', 'InStr(v1, s, "c") * 1000000000'],
	...['InStr(s, KT) * 1000000000', 'InStrRev(vs, "c") * 1000000000'],
	...['InStrB(1, s, "c") * 1000000000', 'StrComp(s, "a", 1) * 32767 * 2'],
	...['Len(UCase$(s)) * 1000000000', 'Len("abc") * 1000000000', '-Len(s) * 1000000000'],
	...['(Len(s) + 1) * 1000000000', '(Len(s) And 3) * 1000000000', 'Len(s) * iv * 10000000'],
	...['Len(iv) * 32767', 'Abs(True) * 32767 * 2', 'Int(True) * 32767 * 2', 'Abs(iv + iv) * 200'],
	...['Abs(Len(s)) * 1000000000', 'Abs(Abs(iv)) * 200', 'Abs(bv) * bv', 'Int(bv) * bv'],
	...['co.Count * 2000000000', 'FreeFile() * 32767 * 2', 'VBA.FreeFile * 32767 * 2'],
	...['Err.Number + 2147483647 + 1', 'Err.LastDllError + 2147483647 + 1'],
];

const FITS: Readonly<Record<string, string>> = {
	'InStr(vs, "c") * 1000000000': 'Double',
	'InStr(1, vs, "c") * 1000000000': 'Double',
	'StrComp(vs, "a") * 32767 * 2': 'Long',
	'Len(UCase(s)) * 1000000000': 'Double',
	'Len(c(1)) * 1000000000': 'Double',
	'LenB(vs) * 1000000000': 'Double',
	'VBA.Len(s) * 1000000000': 'Double',
	'VBA.InStr(s, "c") * 1000000000': 'Double',
	'VBA.Abs(iv) * 200': 'Long',
	'Abs("300") * 200': 'Double',
	'Abs(sg) * 2': 'Single',
	'Abs(iv) * v1': 'Integer',
	'ob.Count * 2000000000': 'Double',
	'Len(s) * v1 * 1000000000': 'Double',
	'KI * 1.5 * 200': 'Double',
	'KI \\ 1 * 200': 'Integer',
	'(KI * v1) * 200': 'Long',
	'KB And KB': 'Boolean',
	'KB + KB': 'Integer',
	'-KMIN': 'Long',
	'KI * 200&': 'Long',
	'KI * 200#': 'Double',
	'KI * 200@': 'Currency',
	'vbYes * 32767': 'Long',
};

it('raises error 6 where a whole number does not fit its type', async () => {
	expect(await results(OVERFLOWS)).toEqual(OVERFLOWS.map((e) => `${e} -> 6Empty`));
});

it('widens beside a Variant, and keeps the type of a result that fits', async () => {
	const expected = Object.entries(FITS).map(([e, type]) => `${e} -> 0${type}`);
	expect(await results(Object.keys(FITS))).toEqual(expected);
});

it('knows key codes as Integers and other constants as Longs', async () => {
	const out: string[] = [];
	const source = `Function Kind(x) As String
Kind = TypeName(x)
End Function
Sub Main()
Debug.Print Kind(vbKeyA); Kind(KeyCodeConstants.vbKeyF1); Kind(vbYes); Kind(vbRed); Kind(vbTab)
End Sub`;
	await createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source }],
		session: { debug: { print: (line: string) => void out.push(line) } },
	}).run('Main');
	expect(out).toEqual(['IntegerIntegerLongLongString']);
});

it('answers constants that name one another without going round', async () => {
	const chain = Array.from({ length: 300 }, (_, i) => `Const C${i} = C${i + 1}`).join('\n');
	const run = await createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `${chain}\nConst C300 = 1\nSub Main()\nDebug.Print C0 * 2\nEnd Sub`,
			},
		],
	}).run('Main');
	expect(run.error).toBeUndefined();
});
