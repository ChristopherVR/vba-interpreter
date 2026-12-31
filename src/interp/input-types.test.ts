// What `Input #` makes of a field for each declared type, as Excel printed it. The columns are
// Date, Boolean, Long, Double, String and Variant; `E13` is the error the statement raised.
import { describe, expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { createInterpreter } from './program';

const NONE = '1899-12-30 00:00:00';
const EXCEL: Readonly<Record<string, string>> = {
	'#TRUE#': 'E13|True|0|0|#TRUE#|True:Boolean',
	'#FALSE#': 'E13|False|0|0|#FALSE#|False:Boolean',
	'5': 'E6|E6|5|5|5|5:Integer',
	'0': 'E6|E6|0|0|0|0:Integer',
	'2.5': 'E6|E6|2|2.5|2.5|2.5:Currency',
	'12abc': 'E6|E6|12|12|12abc|12:Integer',
	'&H10': '1900-01-15 00:00:00|True|16|16|&H10|16:Integer',
	abc: `${NONE}|False|0|0|abc|abc:String`,
	True: `${NONE}|False|0|0|True|True:String`,
	'': `${NONE}|False|0|0||:Empty`,
	'"7"': `${NONE}|False|0|0|7|7:String`,
	'"#TRUE#"': `${NONE}|False|0|0|#TRUE#|#TRUE#:String`,
	'#2024-01-02#': '2024-01-02 00:00:00|E13|0|0|#2024-01-02#|45293:Date',
	'#2024-01-02 03:04:05#': '2024-01-02 03:04:05|E13|0|0|#2024-01-02 03:04:05#|45293:Date',
	'#13:05:00#': '1899-12-30 13:05:00|E13|0|0|#13:05:00#|0:Date',
	'#NULL#': 'E13|E13|0|0|#NULL#|null:Null',
	'#ERROR 5#': 'E13|E13|0|0|#ERROR 5#|Error 5:Error',
	'#x#': 'E13|E13|0|0|#x#|#x#:String',
	'#true#': 'E13|E13|0|0|#true#|#true#:String',
	'#TRUE#x': 'E13|E13|0|0|#TRUE#x|#TRUE#x:String',
	'#': 'E13|E13|0|0|#|#:String',
};

const TYPES = ['Date', 'Boolean', 'Long', 'Double', 'String', 'Variant'];

const reader = (type: string) => `
Sub T${type}()
    Dim v As ${type}
    Open "in.txt" For Input As #1
    On Error Resume Next
    Input #1, v
    If Err Then
        Debug.Print "E" & Err.Number
    ElseIf TypeName(v) = "Null" Then
        Debug.Print "null:Null"
    Else
        Debug.Print ${type === 'Date' ? 'Format$(v, "yyyy-mm-dd hh:nn:ss")' : type === 'Variant' ? 'Shown(v) & ":" & TypeName(v)' : 'v & ""'}
    End If
    Close #1
End Sub`;

const SHOWN = `
Function Shown(v) As String
    If TypeName(v) = "Date" Then Shown = Int(CDbl(v)) Else Shown = CStr(v)
End Function`;

async function run(source: string, files: Record<string, string>): Promise<string[]> {
	const lines: string[] = [];
	const p = createInterpreter({
		modules: [{ name: 'M', kind: 'standard', source: source.replace(/\r?\n/g, '\r\n') }],
		session: {
			debug: { print: (l) => lines.push(l) },
			platform: browserPlatform({ files: new MemoryFileSystem({ files }) }),
		},
	});
	expect(await p.run('Main')).toMatchObject({ status: 'completed' });
	return lines;
}

describe('Input # by declared type', () => {
	it.each(Object.entries(EXCEL))('reads %s', async (field, expected) => {
		const main = `Sub Main()\n${TYPES.map((t) => `    T${t}`).join('\n')}\nEnd Sub`;
		const lines = await run(main + TYPES.map(reader).join('\n') + SHOWN, {
			'in.txt': `${field}\r\n`,
		});
		expect(lines.join('|')).toBe(expected);
	});

	it('reads the field after one with a comma or text behind its #', async () => {
		const source = `Sub Main()
    Dim a, b, c
    Open "in.txt" For Input As #1
    Input #1, a, b, c
    Debug.Print a; "/"; b; "/"; c
End Sub`;
		expect(await run(source, { 'in.txt': '#a,b#,N\r\n' })).toEqual(['#a/b#/N']);
	});

	it('shows a missing argument as Error 448', async () => {
		const source = `Sub Main()
    F
End Sub
Sub F(Optional v)
    Debug.Print v; CStr(v); CLng(v); IsMissing(v); v = CVErr(448)
End Sub`;
		expect(await run(source, {})).toEqual(['Error 448Error 448 448 TrueFalse']);
	});
});
