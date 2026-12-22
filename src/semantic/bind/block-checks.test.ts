import { describe, expect, it } from 'vitest';
import { errorsOf, standard } from './declaration-test-helpers';

describe('Enum blocks', () => {
	it('refuses an empty one, a repeated member, strings and values out of range', () => {
		expect(standard('Enum E\nEnd Enum')).toEqual(['Empty Enum type not allowed @1']);
		expect(standard('Enum E\na = 1\nA = 2\nEnd Enum')).toEqual(['Ambiguous name detected: A @3']);
		expect(standard('Enum E\na = "12"\nb = 3000000000#\nEnd Enum')).toEqual([
			'Invalid inside Enum @2',
			'Overflow @3',
		]);
	});

	it('asks for the Enum of a member two Enums share, only where it is used alone', () => {
		const enums = 'Enum A\nx = 1\nEnd Enum\nEnum B\nx = 2\nEnd Enum\n';
		expect(standard(`${enums}Sub T()\nDebug.Print A.x; B.x\nEnd Sub`)).toEqual([]);
		expect(standard(`${enums}Sub T(x)\nDebug.Print x\nEnd Sub`)).toEqual([]);
		expect(standard(`${enums}Sub T()\nDebug.Print x\nEnd Sub`)).toEqual([
			'Ambiguous name detected: x @8',
		]);
	});
});

describe('Type blocks', () => {
	const FORWARD = 'Forward reference to user-defined type';

	it('refuses an empty one, a repeated member and a repeated name', () => {
		expect(standard('Type R\nEnd Type')).toEqual([
			'User-defined type without members not allowed @1',
		]);
		expect(standard('Type R\na As Long\nA As String\nEnd Type')).toEqual([
			'Duplicate declaration in current scope: A @3',
		]);
		const type = 'Type R\na As Long\nEnd Type\n';
		expect(standard(type + type)).toEqual(['Ambiguous name detected: R @4']);
		expect(standard(`${type}Enum R\na\nEnd Enum`)).toEqual(['Ambiguous name detected: R @1']);
	});

	it('refuses a member of its own or a later Type', () => {
		expect(standard('Type R\nq As R\nEnd Type')).toEqual([`${FORWARD} @2`]);
		expect(standard('Type R\nq() As R\nEnd Type')).toEqual([`${FORWARD} @2`]);
		expect(standard('Type A\nq As B\nEnd Type\nType B\nx As Long\nEnd Type')).toEqual([
			`${FORWARD} @2`,
		]);
	});

	it('refuses Types of two modules that contain each other', () => {
		expect(
			errorsOf({
				A: 'Public Type R\nq As B.S\nEnd Type',
				B: 'Public Type S\nq As A.R\nEnd Type',
			}),
		).toEqual([
			'A: Circular dependencies between modules @2',
			'B: Circular dependencies between modules @2',
		]);
	});

	it('takes an earlier Type, one of another module, and a variable before its Type', () => {
		expect(
			errorsOf({
				M: 'Dim v As B\nType A\nx As Long\nEnd Type\nType B\na As A\nb(3) As A\nc As Other\nEnd Type',
				N: 'Public Type Other\nx As Long\nEnd Type',
			}),
		).toEqual([]);
	});
});

describe('array bounds and fixed-length strings', () => {
	it('refuses ranges without values and more than 60 dimensions', () => {
		expect(
			standard(
				'Const lo = 5\nDim a(10 To -5), b(lo To 4)\nType R\nc(5 To 1) As Long\nEnd Type\nSub T()\nDim d(-1)\nEnd Sub',
			),
		).toEqual([2, 2, 4, 7].map((n) => `Range has no values @${n}`));
		expect(standard('Option Base 1\nDim a(0)')).toEqual(['Range has no values @2']);
		const list = Array.from({ length: 61 }, () => '1').join(', ');
		expect(standard(`Dim a(${list})\nSub T()\nReDim b(${list})\nEnd Sub`)).toEqual([
			'Too many dimensions @1',
			'Too many dimensions @3',
		]);
		expect(standard(`Dim a(${list.slice(3)}), b(0 To 0), c(-5 To -5), d(0)`)).toEqual([]);
	});

	it('refuses lengths outside 1 to 65526', () => {
		expect(
			standard(
				'Const n = 0\nDim a As String * 0, b As String * n, c As String * 65527, d As String * -1',
			),
		).toEqual(Array.from({ length: 4 }, () => 'Invalid length for fixed-length string @2'));
		expect(standard('Dim a As String * 1, b As String * 65526')).toEqual([]);
	});
});
