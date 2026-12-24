import { describe, expect, it } from 'vitest';
import { bindProgram, type BindOptions, type SourceModuleInput } from '../index';

const HEAD = `Private Type R
 a As Long
 s As String
 f(2) As Long
End Type
Private Type Q
 a As Long
End Type
Private Enum E
 One = 1
End Enum
`;
const MORE: SourceModuleInput[] = [
	{ name: 'M2', kind: 'standard', source: 'Public Held() As Long\nPublic Sub Go(): End Sub' },
	{
		name: 'C',
		kind: 'class',
		source: `Public V As Long
Public Sub Go(): End Sub
Public Property Get RO() As Long: End Property
Public Property Let WO(x): End Property
Public Property Let WI(i, x): End Property`,
	},
	{ name: 'D', kind: 'class', source: 'Public W As Long' },
	{ name: 'IFace', kind: 'class', source: 'Public Sub Run(): End Sub' },
	{
		name: 'Impl',
		kind: 'class',
		source: 'Implements IFace\nPrivate Sub IFace_Run(): End Sub',
	},
];

function check(code: string, more = '', options: BindOptions = {}, basic = false): string[] {
	const source = `${HEAD}Sub Main()\n${code}\nEnd Sub\n${more}`;
	return bindProgram([{ name: 'M', kind: 'standard', source, basic }, ...MORE], options)
		.diagnostics.filter((d) => d.severity === 'error')
		.map((d) => d.message);
}

const refused = (cases: readonly (readonly [string, string, string?])[]): void => {
	it.each(cases.map(([code, message, more]) => ({ code, message, more })))(
		'refuses $code',
		({ code, message, more }) => expect(check(code, more)).toEqual([message]),
	);
};
const accepted = (cases: readonly (string | readonly [string, string])[]): void => {
	it.each(
		cases.map((c) => (typeof c === 'string' ? { code: c, more: '' } : { code: c[0], more: c[1] })),
	)('accepts $code', ({ code, more }) => expect(check(code, more)).toEqual([]));
};

const CONTROL = 'For control variable already in use';
const VARIABLE = "Variable required - can't assign to this expression";
const MISMATCH = 'Type mismatch';
const WHOLE = 'Type mismatch: array or user-defined type expected';
const RECORDS =
	"Can't assign or coerce array of fixed-length string or user-defined type to Variant";
const EACH = 'For Each may not be used on array of user-defined type or fixed-length strings';
const CHARACTER = 'Type-declaration character does not match declared data type';

describe('arrays', () => {
	refused([
		['Dim a As Long: a(1) = 1', 'Expected array'],
		['Dim a As R: Debug.Print a(1)', 'Expected array'],
		['Dim a As R: a.s(1) = "x"', 'Expected array'],
		['Const k = 1: Debug.Print k(1)', 'Expected array'],
		['Dim a As Long: Debug.Print UBound(a)', 'Expected array'],
		['Dim o As Object: Debug.Print UBound(o)', 'Expected array'],
		['Debug.Print LBound("a")', 'Expected array'],
		['Dim a As Long: ReDim a(3)', 'Expected array'],
		['Dim a As String: Erase a', 'Expected array'],
		['Dim a(3) As Long: ReDim a(5)', 'Array already dimensioned'],
		['Dim u As R: ReDim u.f(5)', 'Array already dimensioned'],
		['Dim a() As Integer: ReDim a(5) As Long', "Can't change data types of array elements"],
		['Dim a(): ReDim a(5) As Long', "Can't change data types of array elements"],
		['a = 1: ReDim a(5)', 'Invalid ReDim'],
		['Dim a() As Long: ReDim a()', 'Syntax error'],
		['Dim a(3, 3) As Long: a(1) = 1', 'Wrong number of dimensions'],
		['Dim a(3) As Long: Debug.Print a(1, 1)', 'Wrong number of dimensions'],
		['Dim u As R: u.f(1, 1) = 2', 'Wrong number of dimensions'],
		['Dim a(5 To 2)', 'Range has no values'],
		['Dim a(-3) As Long', 'Range has no values'],
		[`Dim a(${Array(61).fill('1').join(',')})`, 'Too many dimensions'],
		['Dim a(3) As String * 4, v: v = a', RECORDS],
		['Dim a(3) As R: Debug.Print IsArray(a)', RECORDS],
		['Dim a(3) As R, o As Object: o.Add a', RECORDS],
		['Dim a(3) As R, v: For Each v In a: Next', EACH],
		['Dim a(3) As String * 4, v: For Each v In a: Next', EACH],
		[
			'Dim a As Long, v: For Each v In a: Next',
			'For Each can only iterate over a collection object or an array',
		],
	]);
	accepted([
		'Dim v: v(1) = 2: ReDim v(3): ReDim v(3) As Long: ReDim v(3) As String: Erase v',
		'ReDim a(3): ReDim a(5) As Long: ReDim b(3) As Long: ReDim b(4)',
		'Dim a() As Long: ReDim a(1 To 2, 3): a(1, 2) = 3: ReDim Preserve a(1 To 2, 4) As Long',
		'Dim a(0) As Long, b(-5 To 10), c(1 To 1): Debug.Print UBound(a) & UBound(b, 1): Erase a',
		`Dim a(${Array(60).fill('1').join(',')})`,
		'ReDim M2.Held(3): M2.Held(1) = 2',
		'Dim a(2), v: a(1) = Array(1, 2): Debug.Print a(1)(0): v = a: For Each v In a: Next',
		'Dim a(2) As R, b(2) As String * 3: Debug.Print UBound(a) & LBound(b) & a(1).f(2)',
		'Dim o As Object: Debug.Print o(1) & UBound(o(1)): Erase o',
		'Dim a() As Long, n As Long: n = Not Not a: If (Not a) = -1 Then Debug.Print n',
		['Dim n: n = F()(1)', 'Function F(Optional i): Dim r(1): F = r: End Function'],
		[
			'',
			'Function F() As Long(): ReDim F(3): End Function\nFunction G(): ReDim G(3): End Function',
		],
	]);
});

describe('ParamArray', () => {
	const from = (code: string): string => `Sub P(ParamArray a())\n${code}\nEnd Sub
Sub ByRefV(x): End Sub\nSub ByValV(ByVal x): End Sub\nSub Arr(x() As Variant): End Sub
Sub Rest(ParamArray x()): End Sub`;
	const wrong = 'Invalid ParamArray use';
	refused([
		['', wrong, from('ReDim Preserve a(3)')],
		['', wrong, from('Erase a')],
		['', wrong, from('ByRefV a')],
		['', wrong, from('Arr a')],
		['', wrong, from('Arr a()')],
	]);
	accepted([
		['', from('ByValV a: Rest a: ByRefV (a): ByRefV a(0): Debug.Print Join(a) & UBound(a)')],
		['', from('Dim v, e: v = a: ByRefV v: Erase v: For Each e In a: Next: a(0) = 5')],
	]);
});

describe('loops and With', () => {
	refused([
		['Dim i: For i = 1 To 2: For i = 1 To 2: Next: Next', CONTROL],
		['Dim i, j: For i = 1 To 2: For j = 1 To 2: For i = 1 To 2: Next: Next: Next', CONTROL],
		['Dim v: For Each v In Array(1): For Each v In Array(1): Next: Next', CONTROL],
		['Dim i As Boolean: For i = False To True: Next', MISMATCH],
		['Dim i(3): For i(1) = 1 To 2: Next', VARIABLE],
		['For Q = 0 To 5: Next', VARIABLE, 'Sub Q(): End Sub'],
		['With 5: End With', 'With object must be user-defined type, Object, or Variant'],
		[
			'Dim n As Long: With n: End With',
			'With object must be user-defined type, Object, or Variant',
		],
	]);
	accepted([
		'Dim i, j: For i = 1 To 2: For j = 1 To 2: Next j, i: For i = 1 To 2: Next',
		'Dim i As Date, j As Currency, u As R: For i = 1 To 2: Next: For j = 1 To 2: Next',
		'Dim u As R, v, o As Object: With u: .a = 1: End With: With v: End With: With o: End With',
	]);
	it('keeps searching open loops bounded by the nesting limit', () => {
		const deep = 20_000;
		const code = `Dim i\n${'For i = 1 To 2\n'.repeat(deep)}${'Next\n'.repeat(deep)}`;
		expect(check(code).length).toBeLessThanOrEqual(1001);
	});
});

describe('targets', () => {
	const G = 'Function G() As Integer: End Function';
	refused([
		['Get #1, 1, 5', VARIABLE],
		['Dim s: Line Input 1, s', 'Expected: #'],
		['Dim s: Input 1, s', 'Expected: #'],
		['Write 1, 5', 'Expected: #'],
		['Get #1, 1, G()', VARIABLE, G],
		['Input #1, 5', VARIABLE],
		['Input #1, G', VARIABLE, G],
		['Line Input #1, "x"', VARIABLE],
		['Const c = 1: Get #1, , c', VARIABLE],
		['Mid("abc", 1) = "x"', VARIABLE],
		['RSet Date = "ab"', VARIABLE],
		['Debug.Print Len(5)', VARIABLE],
		['Debug.Print Len(1 + 1)', VARIABLE],
		['Dim i As Integer: Line Input #1, i', MISMATCH],
		['Dim a(3) As Integer: Input #1, a', MISMATCH],
		['Dim o As Object: Input #1, o', MISMATCH],
		['Open "a" For Input Access Write As #1', 'Invalid Access mode'],
		['Open "a" For Append Access Read As #1', 'Invalid Access mode'],
		['Open "a" For Output Access Read As #1', 'Invalid Access mode'],
		['Dim n As Long: LSet n = 5', 'LSet allowed only on strings and user-defined types'],
		['Dim a(2) As String: LSet a = 5', 'LSet allowed only on strings and user-defined types'],
		['Dim n As Long: RSet n = 5', 'RSet allowed only on strings'],
		['Dim u As R: RSet u = u', 'RSet allowed only on strings'],
		['Len("a") = 5', 'Function call on left-hand side of assignment must return Variant or Object'],
		['Abs = 5', 'Argument not optional: Number'],
	]);
	accepted([
		'Dim b() As Byte, a(2) As Integer, u As R: Get #1, , b: Get #1, , b(): Get #1, , a(1): Get #1, , u',
		'Put #1, , 5: Put #1, , "x" & 1: Dim a, s$, u As R: Input #1, a, s, u.a, u.f(1): Line Input #1, a',
		'Dim s As String * 5, u As R, w As R, v: LSet s = "a": RSet s = "a": LSet u = w: LSet v = "a": LSet u.s = "b"',
		'Dim o As Object: LSet o = "a": RSet o = "a"',
		'Open "a" For Append Access Read Write As #1: Open "a" For Binary Access Read As #1: Open "a" For Input Access Read As #1: Open "a" For Append Access Write As #1: Open "a" Access Read As 1',
		'Dim i As Long, s As String: Debug.Print Len(i) & Len(s & 1) & Len(CStr(5)) & Len(Now) & Len(i = 5)',
		'Date = Now: Time = Now: Mid(M2.Held(1), 1) = "a"',
		['', 'Function F() As Integer: Input #1, F: Get #1, , F: End Function'],
	]);
});

describe('LSet between records, as Excel compiles it', () => {
	const TYPES = `Private Type T: s As String: End Type
Private Type N: n As Long: End Type
Private Type F: f As String * 3: a(1) As Integer: End Type
Private Type J: j As T: End Type
Private Type K: a(1) As String: End Type
Private Type V: v As Variant: End Type
Private Type O: o As Object: End Type
Private Type D: d() As Long: End Type
`;
	const DIMS =
		'Dim t1 As T, t2 As T, n1 As N, f1 As F, j1 As J, k1 As K, v1 As V, o1 As O, d1 As D, x: ';
	const messages = (statement: string) =>
		bindProgram(
			[{ name: 'M', kind: 'standard', source: `${TYPES}Sub Main()\n${DIMS}${statement}\nEnd Sub` }],
			{},
		).diagnostics.map((d) => d.message);
	it.each([
		't1 = n1',
		'n1 = t1',
		'n1 = j1',
		'n1 = k1',
		'n1 = v1',
		'n1 = o1',
		'n1 = d1',
		'n1 = 5',
		'n1 = x',
	])('refuses LSet %s', (s) => expect(messages(`LSet ${s}`)).toEqual([MISMATCH]));
	it.each(['t1 = t2', 'n1 = f1', 'f1 = n1'])('takes LSet %s', (s) =>
		expect(messages(`LSet ${s}`)).toEqual([]),
	);
});

describe('values and arguments', () => {
	refused([
		['Dim x As LongLong, n As Long: n = x', MISMATCH],
		['Dim x As LongPtr, n As Integer: n = x + 1', MISMATCH],
		['Dim x As LongLong: S x', MISMATCH, 'Sub S(ByVal n As Long): End Sub'],
		['Dim u As R, w As Q: u = w', MISMATCH],
		['Dim u As R: u = 5', MISMATCH],
		['Dim n As Long, a(2) As Long: n = a', MISMATCH],
		['Dim a(2) As Long: Debug.Print a + 1', MISMATCH],
		['S 5', WHOLE, 'Sub S(a() As Long): End Sub'],
		['S 5', WHOLE, 'Private Sub S(a As R): End Sub'],
		['Dim n As Long: S n', WHOLE, 'Sub S(a() As Long): End Sub'],
		['Dim u As R: S u.a', 'ByRef argument type mismatch: a', 'Sub S(a As Integer): End Sub'],
		['Dim u As R: S u.f(1)', 'ByRef argument type mismatch: f', 'Sub S(a As Integer): End Sub'],
		['Dim x As New C: S x', 'ByRef argument type mismatch', 'Sub S(a As D): End Sub'],
		['Dim o As Object: o = Nothing', 'Invalid use of object'],
		['Dim o As Object: If o = Nothing Then o = 1', 'Invalid use of object'],
		['Dim x: x = Nothing & "a"', 'Invalid use of object'],
		['Dim n As Long: Debug.Print TypeOf n Is C', MISMATCH],
	]);
	accepted([
		'Dim x As LongLong, n As Long, v, d As Double, p As LongPtr: n = CLng(x): v = x: n = v: d = x: p = x: x = p: x = n',
		'Dim b() As Byte, s As String: b = "ab": s = b: s = b & "": b = s',
		['Dim b() As Byte: S b', 'Sub S(ByVal t As String): End Sub'],
		[
			'Dim v, u As R, a() As Long: S v: T a: P u',
			'Sub S(a() As Variant): End Sub\nSub T(a() As Long): End Sub\nPrivate Sub P(a As R): End Sub',
		],
		[
			'Dim u As R, c1 As New C: S u.a: S c1.V: S (u.s): T u.s',
			'Sub S(a As Long): End Sub\nSub T(a): End Sub',
		],
		['Dim i As New Impl, f As IFace, o As Object: S i: S f: S o', 'Sub S(a As IFace): End Sub'],
		'Dim o As Object: Set o = Nothing: Debug.Print o Is Nothing, IIf(o Is Nothing, Nothing, o) Is Nothing',
	]);
	it('knows a LongPtr is a Long in 32-bit code', () => {
		const code = 'Dim x As LongPtr, n As Long: n = x';
		expect(check(code)).toEqual([MISMATCH]);
		expect(check(code, '', { constants: { Win64: false } })).toEqual([]);
	});
});

describe('names', () => {
	refused([
		['M2', 'Expected procedure, not module'],
		['Dim x: x = M2', 'Expected variable or procedure, not module'],
		['M2 = 1', 'Expected variable or procedure, not module'],
		['VBA', 'Expected procedure, not project or library'],
		['Dim x: x = VBA', 'Expected variable or procedure, not project'],
		['Dim x: x = E', 'Expected variable or procedure, not Enum type'],
		['E = 1', 'Expected variable or procedure, not Enum type'],
		['R 1', 'Expected procedure, not user-defined type'],
		['Dim a As Long: Call a', 'Expected procedure, not variable'],
		['Dim s As String: Debug.Print s.Length', 'Invalid qualifier'],
		['Dim a(2): a.Foo 1', 'Invalid qualifier'],
		['Dim n As Long: Debug.Print n!Foo', 'Invalid qualifier'],
		['Debug.Print Error.Number', 'Invalid qualifier'],
		['Dim m As New M2', 'Invalid use of New keyword'],
		['Dim m As New Long', 'Invalid use of New keyword'],
		['Dim m As New R', 'Invalid use of New keyword'],
		['Dim m As New Object', 'Invalid use of New keyword'],
		['Dim m As Object: Set m = New M2', 'Invalid use of New keyword'],
		['Dim m As Object: Set m = New R', 'Invalid use of New keyword'],
		['', 'Syntax error', 'Function F() As New Collection: End Function'],
		['', 'Syntax error', 'Sub F(a As New Collection): End Sub'],
		['Dim p As LongPtr: p = AddressOf Main', 'Invalid use of AddressOf operator'],
		[
			'Dim c1 As New C: S AddressOf c1.Go',
			'Invalid use of AddressOf operator',
			'Sub S(ByVal p As LongPtr): End Sub',
		],
		[
			'Dim c1 As New C: Debug.Print c1.WO',
			"Property Get can't be executed on write-only property: WO",
		],
	]);
	accepted([
		'M2.Go: Dim x: x = E.One: x = VBA.Left("a", 1): x = VbMsgBoxResult.vbYes: x = TypeName(Err)',
		'Dim c1 As New C, d1 As New Collection, u As R, v, o As Object: v.Foo: o.Bar: o!Foo = 1: u.a = v!x: Set o = New C',
		'Dim c1 As New C: c1.WI(1) = 5: c1.WO = 5: Debug.Print c1.RO',
		['S AddressOf Main: S AddressOf M2.Go', 'Sub S(ByVal p As LongPtr): End Sub'],
		'R = 5: Debug.Print R',
	]);
});

describe('type-declaration characters', () => {
	refused([
		['Debug.Print Asc$("a")', CHARACTER],
		['Debug.Print Abs%(1)', CHARACTER],
		['Debug.Print Left%("abc", 1)', CHARACTER],
		['Debug.Print DateSerial$(2020, 1, 1)', CHARACTER],
		['Dim x As Long: x$ = "5"', CHARACTER],
		['Dim x&: Debug.Print x!', CHARACTER],
		['Dim b As Boolean: b% = 1', CHARACTER],
		['Debug.Print F$(1)', CHARACTER, 'Function F(a): End Function'],
		['Dim u As R: u.s% = 1', CHARACTER],
		['Dim x% As String', 'Type-declaration character not allowed'],
		['Const y% As Integer = 5', 'Type-declaration character not allowed'],
		['', 'Type-declaration character not allowed', 'Function F%() As Long: End Function'],
		['', 'Type-declaration character not allowed', 'Sub F(a% As Long): End Sub'],
		['MyVar = 20: MyVar% = 25', 'Type-declaration character not allowed'],
		['MyStr$ = "a": MyStr = "x"', 'Type-declaration character required'],
	]);
	accepted([
		'Dim a$, b%, n As Long, e1 As E, p As LongPtr: a = "x": a$ = "y": b% = 1: n& = 2: e1& = 1: p^ = 1: p& = 2',
		'Dim a$(3), c() As Double: a$(1) = "x": a(2) = "y": ReDim c#(3): MyStr$ = "a": MyStr$ = "b"',
		'Debug.Print Join$(Array("a")) & Replace$("a", "a", "b") & MonthName$(1) & TypeName$(1) & Format$(1) & InputBox$("a") & StrConv$("a", 1)',
		'Debug.Print Val#("1") & Timer! & Date$ & Error$(5) & Asc%("a") & StrReverse$("a")',
		[
			'Debug.Print F$(1) & G$',
			'Function F(a) As String: F$ = "q": End Function\nFunction G$(): G = "a": End Function',
		],
	]);
	it('goes by the DefType of the letter', () => {
		const source = 'DefStr S\nDefInt I\nSub Main()\ns$ = "a": s = "b": i = 1: i% = 2\nEnd Sub';
		expect(bindProgram([{ name: 'M', kind: 'standard', source }]).diagnostics).toEqual([]);
	});
});

describe('built-in classes and library calls', () => {
	const MISSING = 'Method or data member not found: Nope';
	refused([
		['Dim k As New Collection: k.Nope', MISSING],
		['Dim k As New Scripting.Dictionary: k.Nope 1', MISSING],
		['Dim k As Scripting.Folder: Debug.Print k.Nope', MISSING],
		['Err.Nope', MISSING],
		['Debug.Nope 1', MISSING],
		['Dim k As New Collection: k.Remove', 'Argument not optional'],
		['Dim k As New Collection: Debug.Print k.Item', 'Argument not optional'],
		['Err.Raise', 'Argument not optional'],
		['Debug.Print InStr("a")', 'Argument not optional: String2'],
		['Debug.Print InStr(1, "abc", , 1)', 'Argument not optional: String2'],
		['Debug.Print InStr(String1:="abc")', 'Argument not optional: String2'],
		['Debug.Print Mid("abc", , 1)', 'Argument not optional: Start'],
		['Debug.Print Format(, "yy")', 'Argument not optional: Expression'],
		['Dim a(3): Debug.Print UBound(, 1)', 'Argument not optional: ArrayName'],
	]);
	accepted([
		'Dim k As New Collection, o: k.Add 1, "a": k.Add , "k": k.Add Item:=1: Debug.Print k.Count & k(1) & k!a: Set o = k.[_NewEnum]',
		'Dim k As New Scripting.Dictionary: k.Add "a", 1: k("b") = 2: k.Item("c") = 3: k.Key("a") = "z": k.CompareMode = 1: k.RemoveAll',
		'Dim k As Dictionary, f As Folder: k.Nope: f.Nope',
		'Err.Raise 5: Err.Clear: Debug.Assert True: Debug.Print Err.LastDllError & VBA.Err.Number',
		'Debug.Print InStr("a", "b") & InStr(, "a", "b") & InStr(1, String1:="a", String2:="b") & InStr("a", String2:="b") & Choose(1, , 2)',
	]);
});

describe('leniency', () => {
	it('leaves plain Basic as it was', () => {
		const basic = (code: string): string[] => check(code, '', {}, true);
		expect(
			basic('Dim a As Long, b As Boolean: b = Nothing: For b = 0 To 1: Next: a(1) = 2'),
		).toEqual([]);
		expect(
			basic('Dim a() As Integer, x% As Long: ReDim a(5) As Long: ReDim a(): Input 1, x'),
		).toEqual([]);
		expect(basic('Dim i: For i = 1 To 2: For i = 1 To 2: Next: Next: With 5: End With')).toEqual(
			[],
		);
	});

	it('leaves the names of a form to its host', () => {
		const source = 'Sub Main()\nCalendar.Value = 1: Date.Text = "a": Abs = 5\nEnd Sub';
		expect(
			bindProgram([{ name: 'F', kind: 'form', source }], { formObjects: true }).diagnostics,
		).toEqual([]);
	});

	it('leaves undeclared names to a global host object', () => {
		const code = 'Cells$ = "a": Cells = 1: ReDim Cells(3): Foo(1, 2) = 3: Bar.Baz';
		expect(check(code, '', { globalObject: true })).toEqual([]);
	});
});
