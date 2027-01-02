import { describe, expect, it } from 'vitest';
import { bindProgram, type SourceModuleInput } from '../index';

const RECORD =
	'Only user-defined types defined in public object modules can be coerced to or from a variant or passed to late-bound functions';
const PUBLIC =
	'Constants, fixed-length strings, arrays, user-defined types and Declare statements not allowed as Public members of object modules';

const messages = (modules: SourceModuleInput[]): string[] =>
	bindProgram(modules)
		.diagnostics.filter((d) => d.severity === 'error')
		.map((d) => d.message);

const body = (code: string, head = ''): string[] =>
	messages([
		{ name: 'M', kind: 'standard', source: `${head}\nSub Main()\n${code}\nEnd Sub` },
		{
			name: 'Holder',
			kind: 'class',
			source: `Public Property Get Item() As Object
Attribute Item.VB_UserMemId = 0
End Property`,
		},
	]);

const TYPE = 'Private Type T\n a As Long\nEnd Type\nEnum E\n One = 1\nEnd Enum\nSub Foo(): End Sub';

describe('assignments the editor refuses', () => {
	it.each([
		['Const K = 1: K = 2', 'Assignment to constant not permitted'],
		['One = 2', 'Assignment to constant not permitted'],
		['vbRed = 2', 'Assignment to constant not permitted'],
		['Const K = 1: For K = 1 To 2: Next', 'Assignment to constant not permitted'],
		['Dim s As String: For s = 1 To 2: Next', 'Type mismatch'],
		['Dim s As Object: For s = 1 To 2: Next', 'Type mismatch'],
		['Dim b As Boolean: For b = False To True: Next', 'Type mismatch'],
		[
			'Dim n As Long, c As New Collection: For Each n In c: Next',
			'For Each control variable must be Variant or Object',
		],
		[
			'Dim o As Object, a(2) As Object: For Each o In a: Next',
			'For Each control variable on arrays must be Variant',
		],
		['Dim r As T, v: v = r', RECORD],
		['Dim r As T, c As New Collection: c.Add r', RECORD],
		['Dim r As T: Debug.Print TypeName(r)', RECORD],
		['Dim n As Long: Set n = Nothing', 'Object required'],
		['Dim n As Long: Debug.Print n Is Nothing', 'Type mismatch'],
		['Dim a(2) As Long, b(2) As Long: a = b', "Can't assign to array"],
		['Dim v: v = Foo', 'Expected Function or variable'],
		['Dim h As New Holder, s As String: s = h', 'Type mismatch'],
	])('%s', (code, message) => expect(body(code, TYPE)).toContain(message));

	it.each([
		'Dim d As Date: For d = 1 To 2: Next',
		'Dim o As Object, v, c As New Collection: For Each o In c: Next: For Each v In c: Next',
		'Dim r As T, q As T: r = q: Debug.Print Len(r) & LenB(r) & VarPtr(r)',
		'Dim v, o As Object: Debug.Print v Is Nothing, o Is Nothing',
		'Dim a() As Long, b(2) As Long: a = b',
		'Dim h As New Holder, o As Object, v: Set o = h: v = h',
	])('accepts %s', (code) => expect(body(code, TYPE)).toEqual([]));
});

describe('object modules', () => {
	const module = (source: string, face = ''): string[] =>
		messages([
			{ name: 'C', kind: 'class', source },
			{ name: 'IFace', kind: 'class', source: face },
		]);

	it.each([
		['Public a(3) As Long', PUBLIC],
		['Public a() As Long', PUBLIC],
		['Public a As String * 3', PUBLIC],
		['Public Const a = 3', PUBLIC],
		['Public Declare Sub Foo Lib "x" ()', PUBLIC],
		[
			'Public Type T\n a As Long\nEnd Type',
			'Cannot define a Public user-defined type within an object module',
		],
	])('%s', (source, message) => expect(module(source)).toEqual([message]));

	it('accepts the Private forms', () => {
		expect(
			module(`Private a(3) As Long, b As String * 3
Private Const c = 3
Private Type T
 a As Long
End Type
Public Enum E
 One
End Enum
Private r As T`),
		).toEqual([]);
	});

	it('wants every member of an interface', () => {
		const face = 'Public Name As String\nPublic Sub Foo(): End Sub\nPrivate Sub Hidden(): End Sub';
		const foo = 'Implements IFace\nPrivate Sub IFace_Foo(): End Sub\n';
		const get = 'Private Property Get IFace_Name() As String: End Property\n';
		const put = 'Private Property Let IFace_Name(ByVal v As String): End Property\n';
		expect(module('Implements IFace', face)).toEqual([
			"Object module needs to implement 'Foo' for interface 'IFace'",
		]);
		expect(module(foo + get, face)).toEqual([
			"Object module needs to implement 'Name' for interface 'IFace'",
		]);
		expect(module(foo + get + put, face)).toEqual([]);
	});

	it('rejects using a local variable above its Dim', () => {
		expect(
			bindProgram([
				{
					name: 'M',
					kind: 'standard',
					source: 'Option Explicit\nSub T()\nx = 1\nDim x As Long\nEnd Sub',
				},
			]).diagnostics.map((d) => d.message),
		).toEqual(['Variable not defined: x']);
		expect(
			bindProgram([
				{ name: 'M', kind: 'standard', source: 'Sub T()\nx = 1\nDim x As Long\nEnd Sub' },
			]).diagnostics.map((d) => d.message),
		).toEqual(['Duplicate declaration in current scope: x']);
		expect(
			bindProgram([
				{
					name: 'M',
					kind: 'standard',
					source: 'Option Explicit\nDim x As Long\nSub T()\nx = 1\nDim x As Long\nEnd Sub',
				},
			]).diagnostics.map((d) => d.message),
		).toEqual(['Duplicate definition: x']);
		expect(
			bindProgram([
				{
					name: 'M',
					kind: 'standard',
					source: 'Option Explicit\nSub T()\nReDim x(1 To 3)\nDim x() As Long\nEnd Sub',
				},
			]).diagnostics.map((d) => d.message),
		).toEqual(['Duplicate declaration in current scope: x']);
		expect(
			bindProgram([
				{
					name: 'M',
					kind: 'standard',
					source: 'Option Explicit\nSub T()\nIf False Then\nDim x As Long\nEnd If\nx = 1\nEnd Sub',
				},
			]).diagnostics,
		).toEqual([]);
	});

	it('takes a member of the module for a use of its name before a local of that name', () => {
		const inClass = (body: string): string[] =>
			bindProgram([
				{
					name: 'K',
					kind: 'class',
					source: `Public Total As Variant\nPublic Function Go()\n${body}\nEnd Function`,
				},
				{ name: 'Other', kind: 'standard', source: 'Public Held As Variant' },
			]).diagnostics.map((d) => d.message);
		const refused = ['Duplicate definition: Total'];
		expect(inClass('Go = Me.Total\nDim Total')).toEqual(refused);
		expect(inClass('Me.Total = 1\nConst Total = 3')).toEqual(refused);
		expect(inClass('Dim o As K\nSet o = Me\nGo = o.Total\nStatic Total')).toEqual(refused);
		expect(inClass('With Me\nGo = .Total\nEnd With\nDim Total')).toEqual(refused);
		// What is declared first hides the member, and nothing else says which module a name is of.
		expect(inClass('Dim Total\nGo = Me.Total')).toEqual([]);
		expect(inClass('Dim o As Object\nSet o = Me\nGo = o.Total\nDim Total')).toEqual([]);
		expect(inClass('Go = Other.Held\nDim Held')).toEqual([]);
		expect(
			bindProgram([
				{
					name: 'M',
					kind: 'standard',
					source: 'Public Total\nSub T()\nDebug.Print M.Total\nDim Total\nEnd Sub',
				},
			]).diagnostics.map((d) => d.message),
		).toEqual(refused);
	});
});
