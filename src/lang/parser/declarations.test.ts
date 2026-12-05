import { describe, expect, it } from 'vitest';
import { parseOk, show, strip } from '../__fixtures__/helpers';
import type { ModuleMember } from '../ast/declarations';

const member = (source: string): ModuleMember => {
	const module = parseOk(source);
	expect(module.members).toHaveLength(1);
	return module.members[0] as ModuleMember;
};

describe('options', () => {
	it('parses every Option statement', () => {
		expect(member('Option Explicit').kind).toBe('OptionExplicit');
		expect(member('Option Base 1')).toMatchObject({ kind: 'OptionBase', base: 1 });
		expect(member('Option Compare Text')).toMatchObject({ kind: 'OptionCompare', mode: 'Text' });
		expect(member('Option Compare Database')).toMatchObject({ mode: 'Database' });
		expect(member('Option Private Module').kind).toBe('OptionPrivateModule');
	});
});

describe('variables and constants', () => {
	it('parses scopes, arrays, fixed strings, As New and WithEvents', () => {
		const declaration = member(
			'Private a As Long, b(1 To 5, 3) As String * 10, c As New Collection, d, e%, WithEvents app As Application',
		);
		if (declaration.kind !== 'VariableDeclaration') throw new Error();
		expect(declaration.keyword).toBe('Private');
		const [a, b, c, d, e, app] = declaration.declarators;
		expect(a?.asClause?.type).toMatchObject({ name: 'Long', builtin: 'Long' });
		expect(b?.dimensions?.bounds.map((x) => `${show(x.lower)}..${show(x.upper)}`)).toEqual([
			'1..5',
			'_..3',
		]);
		expect(show(b?.asClause?.fixedLength ?? null)).toBe('10');
		expect(c?.asClause).toMatchObject({ isNew: true, type: { name: 'Collection', builtin: null } });
		expect(d?.asClause).toBeNull();
		expect(e?.name).toMatchObject({ name: 'e', suffix: '%' });
		expect(app?.withEvents).toBe(true);
		expect(member('Dim arr() As Variant')).toMatchObject({
			declarators: [{ dimensions: { bounds: [] } }],
		});
		expect(member('Public x As Excel.Range')).toMatchObject({
			keyword: 'Public',
			declarators: [{ asClause: { type: { name: 'Excel.Range' } } }],
		});
		expect(member('Global g As Integer')).toMatchObject({ keyword: 'Global' });
	});
	it('parses constants with and without types', () => {
		const declaration = member('Public Const A = 1, B As String = "x" & "y"');
		expect(strip(declaration)).toMatchObject({
			kind: 'ConstDeclaration',
			scope: 'Public',
			declarators: [{ name: { name: 'A' } }, { asClause: { type: { name: 'String' } } }],
		});
	});
});

describe('types, enums, declares, events', () => {
	it('parses user-defined types', () => {
		const declaration = member(
			'Private Type Employee\n  Name As String * 30\n  Scores(1 To 3) As Integer\n  Boss As Object\nEnd Type',
		);
		if (declaration.kind !== 'TypeDeclaration') throw new Error();
		expect(declaration.members.map((m) => m.name.name)).toEqual(['Name', 'Scores', 'Boss']);
		expect(declaration.members[1]?.dimensions?.bounds).toHaveLength(1);
	});
	it('parses enums with and without values', () => {
		const declaration = member(
			'Public Enum Colour\n  Red = 1\n  Green\n  [_Last] = &HFF\nEnd Enum',
		);
		if (declaration.kind !== 'EnumDeclaration') throw new Error();
		expect(declaration.members.map((m) => [m.name.name, show(m.value)])).toEqual([
			['Red', '1'],
			['Green', '_'],
			['_Last', '&HFF'],
		]);
	});
	it('parses Declare statements', () => {
		const declaration = member(
			'Private Declare PtrSafe Function GetTickCount Lib "kernel32" Alias "GetTickCount64" () As LongLong',
		);
		expect(declaration).toMatchObject({
			kind: 'DeclareStatement',
			ptrSafe: true,
			procedureKind: 'Function',
			lib: 'kernel32',
			alias: 'GetTickCount64',
			parameters: [],
		});
		expect(member('Declare Sub Sleep Lib "kernel32" (ByVal ms As Long)')).toMatchObject({
			ptrSafe: false,
			procedureKind: 'Sub',
			alias: null,
			parameters: [{ passing: 'ByVal' }],
		});
	});
	it('parses events, Implements and DefType', () => {
		expect(member('Public Event Changed(ByVal OldValue As Variant)')).toMatchObject({
			kind: 'EventDeclaration',
			parameters: [{ name: { name: 'OldValue' } }],
		});
		expect(member('Implements IShape')).toMatchObject({
			kind: 'ImplementsStatement',
			type: { name: 'IShape' },
		});
		expect(strip(member('DefInt A-C, X'))).toMatchObject({
			kind: 'DefTypeStatement',
			type: 'Integer',
			ranges: [
				{ from: 'A', to: 'C' },
				{ from: 'X', to: 'X' },
			],
		});
		expect(member('DefLngPtr P')).toMatchObject({ type: 'LongPtr' });
	});
});

describe('procedures', () => {
	it('parses Sub, Function and Property headers', () => {
		expect(
			member(
				'Private Static Function Total(ByVal a As Long, Optional b As Long = 2, ParamArray rest() As Variant) As Double\nEnd Function',
			),
		).toMatchObject({
			kind: 'ProcedureDeclaration',
			procedureKind: 'Function',
			scope: 'Private',
			isStatic: true,
			returnType: { type: { name: 'Double' } },
			parameters: [
				{ name: { name: 'a' }, passing: 'ByVal', optional: false },
				{ name: { name: 'b' }, optional: true, defaultValue: { value: 2 } },
				{ name: { name: 'rest' }, paramArray: true, isArray: true },
			],
		});
		expect(member('Friend Property Get Value() As Variant\nEnd Property')).toMatchObject({
			procedureKind: 'PropertyGet',
			scope: 'Friend',
		});
		expect(member('Property Let Value(ByVal v As Variant)\nEnd Property')).toMatchObject({
			procedureKind: 'PropertyLet',
			scope: null,
		});
		expect(member('Public Property Set Target(ByVal r As Range)\nEnd Property')).toMatchObject({
			procedureKind: 'PropertySet',
		});
		expect(member('Function Names() As String()\nEnd Function')).toMatchObject({
			returnType: { isArray: true },
		});
		expect(member('Sub Fill(ByRef cells() As Range)\nEnd Sub')).toMatchObject({
			parameters: [{ passing: 'ByRef', isArray: true }],
		});
		expect(member('Function Name$(x)\nEnd Function')).toMatchObject({
			name: { name: 'Name', suffix: '$' },
		});
	});
	it('collects procedure attributes apart from the body', () => {
		const procedure = member(
			'Public Property Get Item(ByVal i As Long) As Variant\nAttribute Item.VB_UserMemId = 0\n  Item = i\nEnd Property',
		);
		expect(procedure).toMatchObject({
			attributes: [{ name: 'Item.VB_UserMemId' }],
			body: [{ kind: 'Assignment' }],
		});
	});
	it('records the End line span', () => {
		const procedure = member('Sub A()\nEnd Sub');
		expect(procedure).toMatchObject({
			endSpan: { start: { line: 2, column: 1 }, end: { line: 2, column: 8 } },
		});
	});
});
