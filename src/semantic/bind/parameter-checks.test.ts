import { describe, expect, it } from 'vitest';
import { standard } from './declaration-test-helpers';

const TYPE = 'Type R\na As Long\nEnd Type\n';

describe('parameter lists', () => {
	it.each([
		['Optional a, b', 'Expected: Optional'],
		['Optional a, ParamArray b()', "Can't have paramarrays with optional arguments"],
		['ParamArray a(), Optional b', "Can't have paramarrays with optional arguments"],
		['ParamArray a(), b', 'Syntax error'],
		['ByVal ParamArray a()', 'Syntax error'],
		['ParamArray a() As Long', 'ParamArray must be declared as an array of Variant'],
		['ParamArray a', 'ParamArray must be declared as an array of Variant'],
		['ParamArray a$()', 'ParamArray must be declared as an array of Variant'],
		['a, A', 'Duplicate declaration in current scope: A'],
		['ByVal a() As Long', 'Array argument must be ByRef'],
		['ByVal a As R', 'User-defined type may not be passed ByVal'],
		['Optional a As R', 'Invalid optional parameter type'],
		['Optional a() As Long', 'Optional argument must be Variant'],
		['a As String * 3', 'Syntax error'],
		['a As New Collection', 'Syntax error'],
		['Optional a As Object = 5', 'Type mismatch'],
		['Optional a As Integer = 40000', 'Overflow'],
	])('refuses (%s)', (list, message) => {
		expect(standard(`${TYPE}Sub F(${list})\nEnd Sub`)).toEqual([`${message} @4`]);
	});

	it.each([
		'a, ParamArray b()',
		'ParamArray b() As Variant',
		'a, Optional b, Optional ByVal c As Long = 2',
		'a() As Long, b As R, c() As R',
		'ByVal a, ByVal b As Object, ByVal c As XlThing',
		'Optional a As Object = Nothing, Optional b As Collection = Nothing',
		'Optional a As XlThing = 5, Optional b As Date = #1/1/2000#',
		'Optional a As String = vbNullString, Optional b = Null',
	])('takes (%s)', (list) => {
		expect(standard(`${TYPE}Sub F(${list})\nEnd Sub`)).toEqual([]);
	});

	it('reads the type of a ParamArray under DefType', () => {
		expect(standard('DefInt A-B\nSub F(ParamArray a())\nEnd Sub')).toEqual([
			'ParamArray must be declared as an array of Variant @2',
		]);
		expect(
			standard(
				'DefInt A-B\nSub F(ParamArray a() As Variant)\nEnd Sub\nSub G(ParamArray c())\nEnd Sub',
			),
		).toEqual([]);
	});

	it('keeps a function name for its result', () => {
		expect(standard('Function q()\nDim q\nEnd Function')).toEqual([
			'Duplicate declaration in current scope: q @2',
		]);
		expect(standard('Function q(q)\nEnd Function')).toEqual([
			'Duplicate declaration in current scope: q @1',
		]);
		expect(standard('Sub q()\nDim q\nEnd Sub\nSub r(r)\nEnd Sub')).toEqual([]);
		expect(standard('Function q() As Long()\nReDim q(3)\nEnd Function')).toEqual([]);
	});

	it('refuses a fixed-length result', () => {
		expect(standard('Function q() As String * 5\nEnd Function')).toEqual(['Syntax error @1']);
	});
});

describe('property procedures', () => {
	const ODD = 'Definitions of property procedures for the same property are inconsistent';
	const VALUE = 'Argument required for Property Let or Property Set: P';
	const get = (list: string, type: string) => `Property Get P(${list}) As ${type}\nEnd Property\n`;
	const put = (kind: string, list: string) => `Property ${kind} P(${list})\nEnd Property\n`;

	it.each([
		['the value type', get('', 'Long') + put('Let', 'v As String')],
		['a Variant result', get('', 'Variant') + put('Let', 'v As Long')],
		['the number of parameters', get('i', 'Long') + put('Let', 'v As Long')],
		['an index type', get('a As Integer', 'Long') + put('Let', 'a As Long, v As Long')],
		['the indexes of Set', get('a', 'Object') + put('Set', 'v As Object')],
		['Let and Set', put('Let', 'v') + put('Set', 'i, v As Object')],
	])('compares %s', (_, source) => {
		expect(standard(source)).toEqual([`${ODD} @3`]);
	});

	it('needs a value, and an object for Set', () => {
		for (const list of ['', 'Optional v', 'ParamArray v()'])
			expect(standard(put('Let', list))).toEqual([`${VALUE} @1`]);
		expect(standard(put('Set', 'v As Long'))).toEqual([`${ODD} @1`]);
	});

	it('takes what goes together', () => {
		for (const source of [
			get('', 'Variant') + put('Let', 'ByVal v') + put('Set', 'v As Object'),
			get('Optional i', 'Long') + put('Let', 'Optional i, v As Long'),
			get('ParamArray i()', 'Long') + put('Let', 'ParamArray i(), v As Long'),
			get('a', 'Long') + put('Let', 'other, v As Long'),
			get('', 'Collection') + put('Set', 'v As Variant'),
			get('', 'Dictionary') + put('Set', 'v As Scripting.Dictionary'),
			get('', 'XlThing') + put('Let', 'v As Long'),
			`Enum E\na\nEnd Enum\n${get('', 'E')}${put('Let', 'v As Long')}`,
			get('', 'Long()') + put('Let', 'v() As Long'),
		])
			expect(standard(source)).toEqual([]);
	});
});
