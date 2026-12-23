// The order in which the Mid and MidB statements evaluate their operands, as observed in desktop
// Excel: the target's subscripts, the start, the length, then the replacement. The array element is
// checked before the operands after it run, and read when they have.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

async function run(source: string, ...classes: [string, string][]) {
	const out: string[] = [];
	const program = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source },
			...classes.map(([name, text]) => ({ name, kind: 'class' as const, source: text })),
		],
		session: { debug: { print: (line: string) => void out.push(line) } },
	});
	expect(program.diagnostics).toEqual([]);
	const r = await program.run('Main');
	expect(r.error).toBeUndefined();
	return out;
}

const PARTS = `Private seq As String
Private Function Part(ByVal tag As String, ByVal number As Long) As Long
    seq = seq & tag
    Part = number
End Function
Private Function Replacement() As String
    seq = seq & "v"
    Replacement = "Z"
End Function
Public Sub Mark(ByVal tag As String)
    seq = seq & tag
End Sub
`;

it('uses one checked array element for both the read and write in Mid and MidB', async () => {
	const out = await run(`Option Explicit
${PARTS}
Public Sub Main()
    Dim a(1 To 2) As String, m(1 To 2, 1 To 2) As String
    a(1) = "abc"
    a(2) = "def"
    m(1, 2) = "ghi"
    Mid(a(Part("i", 1)), Part("s", 2), Part("l", 1)) = Replacement()
    Debug.Print seq & "|" & a(1) & "|" & a(2)
    seq = ""
    MidB(m(Part("i", 1), Part("j", 2)), Part("s", 3)) = Replacement()
    Debug.Print seq & "|" & m(1, 2)
End Sub`);
	expect(out).toEqual(['islv|aZc|def', 'ijsv|gZi']);
});

it('checks the array slot before evaluating replacement and reads it after replacement', async () => {
	const out = await run(`Option Explicit
Private a(1 To 2) As String
Private seq As String
Private Function Start() As Long
    seq = seq & "s"
    Start = 2
End Function
Private Function Replacement() As String
    seq = seq & "v"
    a(1) = "XYZ"
    Replacement = "Q"
End Function
Public Sub Main()
    a(1) = "abc"
    Mid(a(1), Start()) = Replacement()
    Debug.Print seq & "|" & a(1)
    seq = ""
    On Error Resume Next
    Mid(a(3), Start()) = Replacement()
    Debug.Print seq & ":" & Err.Number
End Sub`);
	expect(out).toEqual(['sv|XQZ', ':9']);
});

it('finds an element of an array in a Variant and the field of an element the same way', async () => {
	const out = await run(`Private Type R
S As String
End Type
Private rows(1 To 2) As R
${PARTS}
Public Sub Main()
    Dim v
    v = Array(Array("abc", "def"))
    Mid(v(Part("i", 0))(Part("j", 1)), Part("s", 2), Part("l", 1)) = Replacement()
    Debug.Print seq & "|" & v(0)(1)
    seq = "": rows(2).S = "ghi"
    Mid(rows(Part("i", 2)).S, Part("s", 2)) = Replacement()
    Debug.Print seq & "|" & rows(2).S
End Sub`);
	expect(out).toEqual(['ijslv|dZf', 'isv|gZi']);
});

const LIST = `Property Get Item(ByVal i As Long) As String
Attribute Item.VB_UserMemId = 0
Mark "g"
Item = "abc"
End Property
Property Get P() As String
Mark "p"
P = "abc"
End Property`;

it('reads the member of an object after the operands, once', async () => {
	const out = await run(
		`${PARTS}
Private Sub Take(ByRef x)
End Sub
Public Sub Main()
    Dim o, v
    Set o = New List
    Mid(o(Part("i", 0)), Part("s", 2), Part("l", 1)) = Replacement()
    Debug.Print seq
    seq = ""
    Mid(o.P, Part("s", 2), Part("l", 1)) = Replacement()
    Debug.Print seq
    seq = "": v = Array(o)
    Take v(Part("i", 0))(Part("j", 1))
    Debug.Print seq
End Sub`,
		['List', LIST],
	);
	expect(out).toEqual(['slvig', 'slvp', 'ijg']);
});

it('keeps the array of the element while the operands run', async () => {
	const out = await run(
		`Public v
Function Drop() As String
v = Empty
Debug.Print "dropped"
Drop = "Z"
End Function
Sub Main()
v = Array("abc", New Tracer)
Mid(v(0), 2, 1) = Drop()
Debug.Print IsEmpty(v)
End Sub`,
		['Tracer', 'Private Sub Class_Terminate()\nDebug.Print "gone"\nEnd Sub'],
	);
	expect(out).toEqual(['dropped', 'gone', 'True']);
});

// Not compared with Excel: what is no object has no element to find, as an index out of bounds.
it('refuses an index of a value that is no array before the operands run', async () => {
	const out = await run(`${PARTS}
Public Sub Main()
    Dim v(1), w
    On Error Resume Next
    Mid(v(0)(Part("i", 1)), Part("s", 2)) = Replacement()
    Debug.Print seq; Err.Number
    seq = "": Err.Clear
    Mid(w(Part("i", 1)), Part("s", 2)) = Replacement()
    Debug.Print seq; Err.Number
End Sub`);
	expect(out).toEqual(['i 13 ', 'i 13 ']);
});
