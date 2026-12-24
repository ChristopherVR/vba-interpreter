// Assignments through what a call returns, arrays written `a()`, and comparisons of numbers with
// text, as Microsoft's language reference describes them.
import { describe, expect, it } from 'vitest';

import { createInterpreter } from './program';

async function run(source: string, ...classes: [string, string][]) {
	const out: string[] = [];
	const program = createInterpreter({
		modules: [
			{ name: 'Main', kind: 'standard', source },
			...classes.map(([name, text]) => ({
				name,
				kind: 'class' as const,
				source: text,
			})),
		],
		session: { debug: { print: (line) => out.push(line) } },
	});
	try {
		const r = await program.run('T');
		return {
			out: out.map((l) => l.trim()),
			error: r.error?.number,
			diagnostics: program.diagnostics.map((d) => d.message),
		};
	} finally {
		program.dispose();
	}
}

const HOLDER = `Public Field As Object
Private m As Object
Property Get D() As Object
    If m Is Nothing Then Set m = CreateObject("Scripting.Dictionary")
    Set D = m
End Property
Property Get N(ByVal i As Long) As Long
End Property`;

const CELL = `Private held
Property Get V()
Attribute V.VB_UserMemId = 0
    V = held
End Property
Property Let V(x)
    held = x
End Property
Sub Fill()
    Me = 4
End Sub`;

describe('assignment through a returned object', () => {
	it('has no place for Set in a late-bound Property Get (error 450)', async () => {
		const body = 'Dim c As Object: Set c = New C: Set c.D("b") = New Collection';
		const r = await run(`Sub T()\n${body}\nEnd Sub`, ['C', HOLDER]);
		expect(r.error).toBe(450);
	});

	it('stores into the object a property returns', async () => {
		const r = await run(
			`Sub T()
Dim c As C: Set c = New C
c.D("a") = 5
Set c.D("b") = New Collection
Set c.Field = CreateObject("Scripting.Dictionary")
c.Field("a") = 6
Debug.Print c.D("a"); TypeName(c.D("b")); c.Field("a")
End Sub`,
			['C', HOLDER],
		);
		expect(r).toEqual({ out: ['5 Collection 6'], error: undefined, diagnostics: [] });
	});

	it('gives the value to the default member of a function result', async () => {
		const r = await run(
			`Sub T()
F = 5: Debug.Print F
G(1) = 6: Debug.Print F
H = 7: Debug.Print H
F.Fill: Debug.Print F
End Sub
Function F() As Cell
Static x As New Cell
Set F = x
End Function
Function G(i) As Object
Set G = F()
End Function
Function H()
H = 1
End Function`,
			['Cell', CELL],
		);
		expect(r).toEqual({ out: ['5', '6', '1', '4'], error: undefined, diagnostics: [] });
	});

	it.each([
		['its class', 'c.V = 5'],
		['a With block', 'With c: .V = 5: End With'],
		['an interface', 'i.V = 5'],
		['an Object', 'o.V = 5'],
		['a standard module', 'P = 5'],
	])('raises 451 for a Property Get that returned no object, through %s', async (_name, line) => {
		const r = await run(
			`Property Get P()
End Property
Sub T()
Dim c As C, i As Face, o As Object
Set c = New C: Set i = c: Set o = c
${line}
Debug.Print "taken"
End Sub`,
			[
				'C',
				'Implements Face\nProperty Get V()\nV = 1\nEnd Property\nPrivate Property Get Face_V()\nEnd Property',
			],
			['Face', 'Property Get V()\nEnd Property'],
		);
		expect(r).toEqual({ out: [], error: 451, diagnostics: [] });
	});

	it('still refuses a result that cannot be an object', async () => {
		expect((await run('Sub T()\nL = 3\nEnd Sub\nFunction L() As Long\nEnd Function')).error).toBe(
			0,
		);
		const late = await run('Sub T()\nDim o As Object: Set o = New C\no.N(1) = 2\nEnd Sub', [
			'C',
			HOLDER,
		]);
		expect(late.error).toBe(451);
	});

	it('refuses Set Me', async () => {
		const r = await run('Sub T()\nEnd Sub', ['C', 'Sub A()\nSet Me = Nothing\nEnd Sub']);
		expect(r.diagnostics).toEqual(['Invalid use of Me keyword']);
	});
});

describe('an array written with empty parentheses', () => {
	it('is the whole array', async () => {
		const r = await run(`Sub T()
Dim a(3) As Integer, b() As Integer, v, x: a(1) = 7
v = a(): b() = a()
Debug.Print UBound(a()); v(1); b(1); UBound(v()); IsArray(a())
For Each x In a(): Debug.Print x;: Next
Debug.Print Second(a()); a(1)
End Sub
Function Second(z): Second = z(1): z(1) = 2: End Function`);
		expect(r).toEqual({
			out: ['3  7  7  3 True', '0  7  0  0  7  2'],
			error: undefined,
			diagnostics: [],
		});
	});
});

describe('omitted arguments of library functions', () => {
	it('keep their place', async () => {
		const r = await run(
			`Sub T()
Dim v: v = Array(1, , 3)
Debug.Print UBound(v); v(2); IsMissing(v(1)); Choose(2, , "b")
CallByName New C, "Opt", VbMethod, , 3
Debug.Print FV(0.1, 2, -1, due:=1) = FV(0.1, 2, -1, , 1)
End Sub`,
			['C', 'Sub Opt(Optional a, Optional b)\nDebug.Print IsMissing(a); b\nEnd Sub'],
		);
		expect(r).toEqual({ out: ['2  3 Trueb', 'True 3', 'True'], error: undefined, diagnostics: [] });
	});
});

describe('comparing a number with text', () => {
	it.each([
		['v = 5: Debug.Print v = "5"; "5" = v; v > "10"', 'TrueTrueTrue'],
		['v = 9: s = "10": Debug.Print s < v; v < s', 'TrueFalse'],
		['v = 5: s = "abc": Debug.Print s = v', 'False'],
		['v = "5": Debug.Print v = 5; v > 10', 'TrueFalse'],
		['v = "abc": Debug.Print v > 10; v = 0', 'TrueFalse'],
		['v = 5: w = "5": Debug.Print v = w; v < w', 'FalseTrue'],
		['v = 5: Select Case v\nCase "5": Debug.Print "yes"\nEnd Select', 'yes'],
	])('%s', async (body, expected) => {
		const r = await run(`Sub T()\nDim v, w, s As String\n${body}\nEnd Sub`);
		expect(r.out).toEqual([expected]);
	});

	it('raises 13 when a declared number meets text that is none', async () => {
		const r = await run('Sub T()\nDim v, i As Integer: v = "abc"\nDebug.Print v > i\nEnd Sub');
		expect(r.error).toBe(13);
	});
});
