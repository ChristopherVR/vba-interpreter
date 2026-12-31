// Statements that must start their line, clauses outside their block, and the order of arguments.
import { describe, expect, it } from 'vitest';
import { expr } from '../__fixtures__/helpers';
import { parseModule } from '../parse';

const messages = (source: string, basic = false) =>
	parseModule(source, { basic }).diagnostics.map((d) => `${d.span.start.line} ${d.message}`);
const inside = (lines: string, basic = false) => messages(`Sub T()\n${lines}\nEnd Sub`, basic);
const FIRST = 'Must be first statement on the line';

describe('statements that must be first on their line', () => {
	it.each([
		['If a Then\nx = 1: Else\nx = 2\nEnd If', `3 ${FIRST}`],
		['If a Then\nx = 1: ElseIf b Then\nx = 2\nEnd If', `3 ${FIRST}`],
	])('refuses %j', (lines, message) => expect(inside(lines)).toEqual([message]));
	it('refuses a procedure after another statement', () => {
		expect(messages('Dim a: Sub T()\nEnd Sub')).toEqual([`1 ${FIRST}`]);
		expect(messages('Sub T()\nEnd Sub: Private Function F()\nEnd Function')).toEqual([
			`2 ${FIRST}`,
		]);
	});
	it.each([
		'If a Then\nx = 1\n10 End If',
		'If a Then\nx = 1\n10 Else\nx = 2\n20 End If',
		'If a Then\nx = 1\nlast: End If',
		'If a Then\nx = 1\nElse: x = 2\nEnd If',
		'If a Then\nx = 1\nElseIf b Then: x = 2\nEnd If',
		'If a Then x = 1: y = 2 Else x = 3: y = 4',
		'x = 1: If a Then\ny = 1\nEnd If',
		'Select Case a\nCase 1: If b Then\ny = 1\nEnd If\nEnd Select',
		'If a Then\n: End If',
		'If a Then\nx = 1: End If: y = 2',
		'If a Then\nWith b\nEnd With: End If',
		'For i = 1 To 2\nIf a Then\nx = 1: End If: Next',
		'If a Then\nx = _\n1\nEnd If: x = 2',
	])('accepts %j', (lines) => expect(inside(lines)).toEqual([]));
	it('accepts a whole procedure on one line, and a modifier before the keyword', () => {
		expect(messages('Public Static Sub T(): x = 1: End Sub')).toEqual([]);
	});
	it('leaves plain Basic as it is', () => {
		expect(inside('If a Then\nx = 1: Else\nEnd If', true)).toEqual([]);
		expect(messages('Dim a: Sub T()\nEnd Sub', true)).toEqual([]);
	});
});

describe('clauses outside their block', () => {
	it('names Case Else', () => {
		expect(inside('Case Else')).toEqual(['2 Case Else outside Select Case']);
		expect(inside('Case 1')).toEqual(['2 Case without Select Case']);
	});
	it('reports a second Else once and keeps the block', () => {
		expect(inside('If a Then\nElse\nx = 1\nElse\nx = 2\nEnd If\ny = 1')).toEqual([
			'5 Else without If',
		]);
		expect(inside('If a Then\nElse\nElseIf b Then\nx = 2\nEnd If')).toEqual(['4 Else without If']);
	});
	it('reads many stray Else clauses in linear time', () => {
		const n = 20_000;
		const result = parseModule(`Sub T()\nIf a Then\n${'Else\nx = 1\n'.repeat(n)}End If\nEnd Sub`);
		expect(result.diagnostics[0]?.message).toBe('Else without If');
	});
});

describe('argument lists', () => {
	it.each(['F a:=1, 2', 'x = F(a:=1, 2)', 'x = o.F(a:=1, , b:=2)', 'Call F(1, a:=1, 2)'])(
		'wants a name after a named argument: %s',
		(line) => expect(inside(line)).toEqual(['2 Expected: named parameter']),
	);
	it.each(['F 1, , a:=2, b:=3', 'x = F(1, a:=G(2, 3), b:=2)', 'F a:=1'])('accepts %s', (line) =>
		expect(inside(line)).toEqual([]),
	);
	it('leaves plain Basic as it is', () => expect(inside('F a:=1, 2', true)).toEqual([]));
	it('takes no names in RaiseEvent', () => {
		expect(inside('RaiseEvent Ev(x:=1)')).toEqual(['2 Syntax error']);
		expect(inside('RaiseEvent Ev(F(x:=1))')).toEqual([]);
	});
	it('takes 60 parameters', () => {
		const header = (n: number) =>
			`Sub T(${Array.from({ length: n }, (_, i) => `p${i}`).join(', ')})\nEnd Sub`;
		expect(messages(header(60))).toEqual([]);
		expect(messages(header(61))).toEqual(['1 Too many arguments']);
	});
});

describe('comparisons written with a space', () => {
	it.each([
		['a < > b', '(<> a b)'],
		['a > < b', '(<> a b)'],
		['a < = b', '(<= a b)'],
		['a = < b', '(<= a b)'],
		['a > = b', '(>= a b)'],
		['a = > b', '(>= a b)'],
	])('%s', (source, tree) => expect(expr(source)).toBe(tree));
	it('joins them in Case, and refuses what is no pair', () => {
		expect(inside('Select Case a\nCase Is < > 1, > = 5\nEnd Select')).toEqual([]);
		expect(inside('x = a < < b')).toEqual(['2 Expected: expression']);
		expect(inside('x = > 3')).toEqual(['2 Expected: expression']);
		expect(inside('x = 1 < > 2', true)).toEqual(['2 Expected: expression']);
	});
});

describe('elements of a Type named with keywords', () => {
	const type = (lines: string, basic = false) =>
		messages(`Private Type R\n${lines}\nEnd Type`, basic);
	it.each(
		`Type Next End Date String Len Open Close Loop Case Is To Print Set Public Private Integer Mod
		Nothing New Me For Sub Function Property Static Else Wend Select As Array Debug Dim True`.split(
			/\s+/,
		),
	)('accepts %s', (name) => {
		expect(type(`${name} As Long`)).toEqual([]);
		expect(type(`before As Long\n${name}(1 To 2) As Long\nafter As Long`)).toEqual([]);
	});
	it('keeps the names and the end of the block', () => {
		const { module } = parseModule('Type R\nEnd As Long\nType(2) As Byte\nEnd Type\nDim x As R');
		expect(module.members).toMatchObject([
			{ kind: 'TypeDeclaration', members: [{ name: { name: 'End' } }, { name: { name: 'Type' } }] },
			{ kind: 'VariableDeclaration' },
		]);
	});
	it('still reports a keyword without a type, and a block without its end', () => {
		expect(type('Next')).toEqual(['2 Expected: identifier', '2 Expected: As']);
		expect(messages('Type R\na As Long\nSub T()\nEnd Sub')).toEqual(['1 Expected: End Type']);
		expect(messages('Dim Next As Long')).toEqual(['1 Expected: identifier']);
		expect(type('Next As Long', true)).toEqual(['2 Expected: identifier']);
	});
});
