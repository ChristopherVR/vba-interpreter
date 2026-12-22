import { describe, expect, it } from 'vitest';
import { bindProgram } from './program';
import { errorsOf, standard } from './declaration-test-helpers';

describe('type names', () => {
	const rec = (field: string) => `Public Type Rec\n${field} As Long\nEnd Type`;

	it('refuses New for types without instances', () => {
		const types = 'Type R\na As Long\nEnd Type\n';
		for (const name of ['Integer', 'Variant', 'Object', 'R', 'M'])
			expect(standard(`${types}Dim x As New ${name}`)).toEqual(['Invalid use of New keyword @4']);
		expect(standard('Sub T()\nDim x As Object\nSet x = New M\nEnd Sub')).toEqual([
			'Invalid use of New keyword @3',
		]);
		expect(
			errorsOf({
				M: 'Dim a As New Collection, b As New C, c(3) As New C, d As New Dictionary, e As New Excel.Application',
				'C:class': '',
			}),
		).toEqual([]);
	});

	it('refuses a standard module, the VBA project and Decimal', () => {
		const source = (type: string) => `Sub T(a As ${type})\nDim b As ${type}\nEnd Sub`;
		const both = (message: string) => [`${message} @1`, `${message} @2`];
		expect(standard(source('M'))).toEqual(both('A module is not a valid type'));
		expect(standard(source('VBA'))).toEqual(both('Expected user-defined type, not project'));
		expect(standard(source('Decimal'))).toEqual(both('Expected: New or type name'));
		expect(errorsOf({ M: source('Sheet1'), 'Sheet1:document': '', N: source('Whatever') })).toEqual(
			[],
		);
	});

	it('asks which module a Type two of them export comes from', () => {
		const others = { A: rec('x'), B: rec('y') };
		expect(errorsOf({ M: 'Dim r As Rec', ...others })).toEqual([
			'M: Ambiguous name detected: Rec @1',
		]);
		expect(
			errorsOf({ M: 'Sub T()\nDim r As B.Rec, s As A.Rec\nr.y = 1: s.x = 1\nEnd Sub', ...others }),
		).toEqual([]);
		expect(errorsOf({ M: `Dim r As Rec\n${rec('z')}`, ...others })).toEqual([]);
		expect(
			errorsOf({ M: 'Dim r As Rec', A: rec('x'), B: rec('y').replace('Public', 'Private') }),
		).toEqual([]);
	});
});

describe('module statements', () => {
	it('takes Friend for the procedures of object modules only', () => {
		expect(standard('Friend Sub A()\nEnd Sub')).toEqual(['Only valid in object module @1']);
		expect(errorsOf({ 'C:class': 'Friend Sub A()\nEnd Sub' })).toEqual([]);
		expect(errorsOf({ 'C:class': 'Friend Enum E\na\nEnd Enum' })).toEqual(['C: Syntax error @1']);
	});

	it('refuses repeated options, letters and compiler constants', () => {
		expect(standard('Option Explicit\nOption Explicit')).toEqual(['Duplicate Option statement @2']);
		expect(standard('Option Explicit\nOption Base 1\nOption Compare Text')).toEqual([]);
		expect(standard('DefInt A-C\nDefStr B')).toEqual(['Duplicate Deftype statement @2']);
		expect(standard('DefInt A-C\nDefStr D, X-Z')).toEqual([]);
		expect(standard('#Const a = 0\n#Const A = 1')).toEqual(['Duplicate definition @2']);
		expect(standard('#Const a = 1\n#Const a = 1')).toEqual([]);
		expect(standard('#If 0 Then\n#Const a = 1\n#Else\n#Const a = 2\n#End If')).toEqual([]);
	});

	it('leaves plain Basic modules alone', () => {
		const source =
			'Option Explicit\r\nOption Explicit\r\nEnum E\r\nEnd Enum\r\nFriend Sub A(Optional a, b)\r\nConst c = Len("a")\r\nDim d(5 To 1)\r\nEnd Sub\r\n';
		const p = bindProgram([{ name: 'M', kind: 'standard', source, basic: true }]);
		expect(p.diagnostics).toEqual([]);
	});
});
