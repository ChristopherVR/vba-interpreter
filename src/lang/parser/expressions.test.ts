import { describe, expect, it } from 'vitest';
import { expr, show } from '../__fixtures__/helpers';
import { parseExpression } from '../parse';

describe('operator precedence ([MS-VBAL] 5.6.9)', () => {
	it('binds arithmetic in VBA order', () => {
		expect(expr('1 + 2 * 3')).toBe('(+ 1 (* 2 3))');
		expect(expr('a \\ b * c')).toBe('(\\ a (* b c))');
		expect(expr('a Mod b \\ c')).toBe('(Mod a (\\ b c))');
		expect(expr('a + b Mod c')).toBe('(+ a (Mod b c))');
		expect(expr('a & b + c')).toBe('(& a (+ b c))');
	});
	it('puts unary minus below ^ and above *', () => {
		expect(expr('-2 ^ 2')).toBe('(- (^ 2 2))');
		expect(expr('-a * b')).toBe('(* (- a) b)');
		expect(expr('2 ^ -1')).toBe('(^ 2 (- 1))');
		expect(expr('- - x')).toBe('(- (- x))');
	});
	it('is left associative, ^ included', () => {
		expect(expr('2 ^ 3 ^ 2')).toBe('(^ (^ 2 3) 2)');
		expect(expr('a - b - c')).toBe('(- (- a b) c)');
		expect(expr('a = b = c')).toBe('(= (= a b) c)');
	});
	it('binds Not below comparisons and above And', () => {
		expect(expr('Not a = b')).toBe('(Not (= a b))');
		expect(expr('Not a And b')).toBe('(And (Not a) b)');
		expect(expr('a Or b And c')).toBe('(Or a (And b c))');
		expect(expr('a Imp b Eqv c Xor d Or e')).toBe('(Imp a (Eqv b (Xor c (Or d e))))');
	});
	it('parses comparison operators, Like and Is', () => {
		expect(expr('a <= b')).toBe('(<= a b)');
		expect(expr('a => b')).toBe('(>= a b)');
		expect(expr('s Like "a*"')).toBe('(Like s "a*")');
		expect(expr('o Is Nothing')).toBe('(Is o Nothing)');
		expect(expr('x & y = "ab"')).toBe('(= (& x y) "ab")');
	});
});

describe('primary expressions', () => {
	it('parses literals', () => {
		expect(expr('True')).toBe('true');
		expect(expr('Null')).toBe('Null');
		expect(expr('Empty')).toBe('Empty');
		expect(expr('#1/1/2000#')).toBe('#36526#');
		expect(expr('"a"')).toBe('"a"');
	});
	it('parses TypeOf, New, AddressOf and Me', () => {
		expect(expr('TypeOf x Is Excel.Range')).toBe('(TypeOf x Excel.Range)');
		expect(expr('Not TypeOf x Is Collection')).toBe('(Not (TypeOf x Collection))');
		expect(expr('New Collection')).toBe('(New Collection)');
		expect(expr('AddressOf Module1.Callback')).toBe('(AddressOf Module1.Callback)');
		expect(expr('Me.Caption')).toBe('Me.Caption');
	});
	it('keeps calls and indexes as CallOrIndex, with named and omitted arguments', () => {
		expect(expr('Cells(1, 2).Value')).toBe('Cells(1, 2).Value');
		expect(expr('f(1, , 3)')).toBe('f(1, _, 3)');
		expect(expr('f(, 2)')).toBe('f(_, 2)');
		expect(expr('MsgBox(Prompt:="x", Buttons:=vbOKOnly)')).toBe(
			'MsgBox(Prompt:="x", Buttons:=vbOKOnly)',
		);
		expect(expr('f()')).toBe('f()');
		expect(expr('a(1)(2)')).toBe('a(1)(2)');
		expect(expr('Foo(ByVal x)')).toBe('Foo(ByVal x)');
	});
	it('parses member, bang and With-relative access', () => {
		expect(expr('rs!Name')).toBe('rs!Name');
		expect(expr('rs![Full Name]')).toBe('rs!Full Name');
		expect(expr('.Range("A1").Value')).toBe('.Range("A1").Value');
		expect(expr('!Key')).toBe('!Key');
		expect(expr('Application.WorksheetFunction.Sum(r)')).toBe(
			'Application.WorksheetFunction.Sum(r)',
		);
		expect(expr('x.End')).toBe('x.End');
	});
	it('keeps parentheses and builtin names', () => {
		expect(expr('(a + b) * c')).toBe('(* [(+ a b)] c)');
		expect(expr('Len(s) + LBound(a)')).toBe('(+ Len(s) LBound(a))');
		expect(expr('String$(3, "x") & Date')).toBe('(& String$(3, "x") Date)');
		expect(expr('Input(5, #1)')).toBe('Input(5, #1)');
	});
	it('reports a missing operand with a span', () => {
		const result = parseExpression('1 +');
		expect(show(result.expression)).toBe('(+ 1 <invalid>)');
		expect(result.diagnostics[0]).toMatchObject({
			code: 'expected',
			message: 'Expected: expression',
		});
	});
	it('records spans on every node', () => {
		const { expression } = parseExpression('a +  bc');
		expect(expression.span).toMatchObject({
			start: { offset: 0, column: 1 },
			end: { offset: 7, column: 8 },
		});
		if (expression.kind !== 'Binary') throw new Error('binary');
		expect(expression.right.span.start).toEqual({ offset: 5, line: 1, column: 6 });
	});
});
