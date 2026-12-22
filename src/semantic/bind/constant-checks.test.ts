import { describe, expect, it } from 'vitest';
import { errorsOf, standard } from './declaration-test-helpers';

const REQUIRED = 'Constant expression required';

describe('constant expressions', () => {
	it.each([
		'Const c = Len("abc")',
		'Const c = Chr(65)',
		'Const c = Now',
		'Const c = 1 + v',
		'Const c = F()',
		'Const c = Nothing',
		'Const c = New Collection',
		'Const c = Nothing Is Nothing',
		'Const c = Err.Number',
		'Const c = o.Value',
		'Dim a(v)',
		'Dim a(1 To F())',
		'Dim s As String * v',
		'Dim a(Rnd)',
	])('refuses %s in a procedure and in a module', (line) => {
		const rest = 'Dim v, o As Object\nFunction F()\nEnd Function';
		expect(standard(`${rest}\nSub T()\n${line}\nEnd Sub`)).toEqual([`${REQUIRED} @5`]);
		expect(standard(`Dim v, o As Object\n${line}\nFunction F()\nEnd Function`)).toEqual([
			`${REQUIRED} @2`,
		]);
	});

	it('refuses a local variable, also an undeclared one', () => {
		expect(standard('Sub T()\nDim n\nn = 3\nDim a(n)\nConst c = q\nEnd Sub')).toEqual([
			`${REQUIRED} @4`,
			`${REQUIRED} @5`,
		]);
	});

	it('refuses variables in Enum values, Type members and Optional defaults', () => {
		expect(
			standard(
				'Dim v\nEnum E\na = v\nEnd Enum\nType R\nb(v) As Long\nEnd Type\nSub T(Optional d = v)\nEnd Sub',
			),
		).toEqual([`${REQUIRED} @3`, `${REQUIRED} @6`, `${REQUIRED} @8`]);
	});

	it('takes constants, Enum members, operators and library constants', () => {
		expect(
			errorsOf({
				M: `Public Const A = M2.B + 1, C As Double = -(1 + A) ^ 2
					Private Const S = vbCrLf & "x", S2 As String = VBA.vbTab, S3 = vbNullString, N = Null
					Const D = E1.x Or 4, F As Boolean = Not (1 = 2), G As Date = #1/2/2020#, H As Byte = "12"
					Const I As Long = &HFFFFFFFF, J As Integer = &HFFFF, K As Long = "1e3", L As Integer = "&HF"
					Enum E1
					x = 1
					z = x + A
					[_w] = CLng(5)
					End Enum
					Const Later = After, After = 2, En As E1 = 2, Em = Empty
					Dim p(1 To After, -1 To 0) As String * After
					Sub T(Optional o As Object = Nothing, Optional q As String = "a" & "b")
					Const loc = After * 2, l2 = loc
					Dim u(loc) As Long, w(l2 To 10), f As String * loc, y(Len("abc"))
					End Sub`,
				M2: 'Public Const B = 3',
			}),
		).toEqual([]);
	});

	it('leaves names a host may give to run time', () => {
		const source =
			'Const a = xlUp, b = Excel.xlDown\nSub T(Optional d As XlDirection = xlUp)\nDim c(xlUp)\nConst e = App.xlUp\nEnd Sub';
		expect(standard(source, { globalObject: true, globals: ['App'] })).toEqual([]);
	});

	it('refuses object, record and array constants', () => {
		expect(
			standard(
				'Type R\na As Long\nEnd Type\nConst a As R = 1\nConst b As Object = Nothing\nConst c As Collection = 5\nConst d As XlThing = 1',
			),
		).toEqual([4, 5, 6].map((n) => `Invalid data type for constant @${n}`));
	});

	it('refuses values the declared type cannot take', () => {
		expect(
			standard(
				'Const a As Long = "abc"\nConst b As Integer = 40000\nConst c As Byte = -1\nConst d As String = 5\nConst e As Integer = 32767.4\nConst f As Boolean = "True"',
			),
		).toEqual(['Type mismatch @1', 'Overflow @2', 'Overflow @3']);
	});
});

describe('circles of constants', () => {
	const CIRCLE = 'Circular dependencies between modules';

	it('finds them in one module, across modules and in an Enum', () => {
		expect(standard('Private Const a = b\nPrivate Const b = a')).toEqual([`${CIRCLE} @1`]);
		expect(standard('Const a = a + 1')).toEqual([`${CIRCLE} @1`]);
		expect(standard('Enum E\nx = y\ny = x\nEnd Enum')).toEqual([`${CIRCLE} @3`]);
		expect(standard('Enum E\nx = z\ny\nz\nEnd Enum')).toEqual([`${CIRCLE} @2`]);
		expect(errorsOf({ A: 'Public Const x = B.y', B: 'Public Const y = A.x' })).toEqual([
			`A: ${CIRCLE} @1`,
			`B: ${CIRCLE} @1`,
		]);
	});

	it('takes a shared dependency', () => {
		expect(standard('Const a = b + c\nConst b = d\nConst c = d\nConst d = 1')).toEqual([]);
	});

	it('follows a long chain and a dense graph in linear time', () => {
		const members = Array.from({ length: 20_000 }, (_, i) => `m${i}`).join('\n');
		expect(standard(`Enum E\n${members}\nEnd Enum\nConst c = m19999`)).toEqual([]);
		// Without a memory of what is known this doubles with every constant.
		const dense = Array.from({ length: 200 }, (_, i) => `Const a${i + 1} As Long = a${i} * a${i}`);
		expect(standard(`Const a0 As Long = 1\n${dense.join('\n')}`)).toEqual([]);
		const circle = Array.from({ length: 400 }, (_, i) => `Const a${i} = a${i + 1} + a0`);
		const found = standard(`${circle.join('\n')}\nConst a400 = a0`);
		expect(found).toHaveLength(100);
	});
});
