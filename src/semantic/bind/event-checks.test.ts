import { describe, expect, it } from 'vitest';
import { errorsOf } from './declaration-test-helpers';

const MISMATCH =
	'Procedure declaration does not match description of event or procedure having same name';
const SOURCE = 'Event E(a As Long, ByVal b As String)\nEvent N()';
const SILENT = 'Object does not source Automation events';

describe('Event declarations', () => {
	it.each([
		['Event E(Optional a)', 'Syntax error'],
		['Event E(ParamArray a())', 'Syntax error'],
		['Private Event E()', 'Syntax error'],
		['Event a_b()', 'Invalid event name: a_b'],
		['Event E(a, a)', 'Duplicate declaration in current scope: a'],
	])('refuses %s', (line, message) => {
		expect(errorsOf({ 'C:class': line })).toEqual([`C: ${message} @1`]);
	});

	it('needs an object module and one name for each event', () => {
		expect(errorsOf({ M: 'Event E()' })).toEqual(['M: Only valid in object module @1']);
		expect(errorsOf({ 'C:class': 'Event E()\nEvent e(x)' })).toEqual([
			'C: Duplicate declaration in current scope: e @2',
		]);
		expect(errorsOf({ 'C:class': 'Public Event E(ByVal a() As Long)' })).toHaveLength(1);
		expect(errorsOf({ 'C:class': 'Public Event E(a() As Long, ByRef b)' })).toEqual([]);
	});
});

describe('RaiseEvent', () => {
	const raise = (...lines: string[]) =>
		errorsOf({
			'C:class': `${SOURCE}\nSub T()\nDim n As Long, s As String, v\n${lines.join('\n')}\nEnd Sub`,
		}).map((e) => e.slice(3));

	it('matches the arguments to the event', () => {
		expect(raise('RaiseEvent E(1)')).toEqual(['Argument not optional: b @5']);
		expect(raise('RaiseEvent E(, "x")')).toEqual(['Argument not optional: a @5']);
		expect(raise('RaiseEvent E(1, "a", 2)')).toEqual([
			'Wrong number of arguments or invalid property assignment @5',
		]);
		expect(raise('RaiseEvent E(a:=1, b:="x")')).toEqual(['Named arguments not allowed @5']);
		expect(raise('RaiseEvent E(s, "x")')).toEqual(['ByRef argument type mismatch: s @5']);
		expect(raise('RaiseEvent N()')).toEqual(['Syntax error @5']);
	});

	it('takes temporaries of another type, and a ByVal parameter anything', () => {
		expect(
			raise('RaiseEvent E(n, s)', 'RaiseEvent E("5", n)', 'RaiseEvent E((s), v)', 'RaiseEvent N'),
		).toEqual([]);
	});
});

describe('WithEvents', () => {
	const variable = (line: string, more: Record<string, string> = {}) =>
		errorsOf({ 'C:class': line, 'S:class': SOURCE, 'Q:class': 'Sub f()\nEnd Sub', ...more });

	it.each([
		['Private WithEvents x As Object', SILENT],
		['Private WithEvents x As Q', SILENT],
		['Private WithEvents x As Collection', SILENT],
		['Private WithEvents x As Long', SILENT],
		['Private WithEvents x(3) As S', 'Syntax error'],
		['Private WithEvents x As New S', 'Syntax error'],
	])('refuses %s', (line, message) => {
		expect(variable(line)).toEqual([`C: ${message} @1`]);
	});

	it('refuses a local one', () => {
		expect(variable('Sub T()\nDim WithEvents x As S\nEnd Sub')).toEqual(['C: Syntax error @2']);
	});

	it('leaves host classes and forms alone', () => {
		const handlers = 'Private Sub x_Open(a, b)\nEnd Sub\nPrivate Function x_Click()\nEnd Function';
		for (const type of ['Workbook', 'Excel.Application', 'F', 'S'])
			expect(variable(`Private WithEvents x As ${type}\n${handlers}`, { 'F:form': '' })).toEqual(
				[],
			);
		expect(errorsOf({ 'ThisWorkbook:document': 'Private Sub Workbook_Open(q)\nEnd Sub' })).toEqual(
			[],
		);
	});

	it.each([
		'Sub x_E(a As Long)',
		'Sub x_E(a As String, ByVal b As String)',
		'Sub x_E(ByVal a As Long, ByVal b As String)',
		'Sub x_E(a As Long, ByVal b As String, c)',
		'Function x_E(a As Long, ByVal b As String)',
		'Sub x_N(a)',
	])('refuses the handler %s', (header) => {
		const end = header.startsWith('Sub') ? 'End Sub' : 'End Function';
		expect(variable(`Private WithEvents x As S\nPrivate ${header}\n${end}`)).toEqual([
			`C: ${MISMATCH} @2`,
		]);
	});

	it('takes other parameter names, and procedures that handle no event', () => {
		expect(
			variable(
				'Private WithEvents x As S\nPrivate Sub x_E(p As Long, ByVal q As String)\nEnd Sub\nSub x_N()\nEnd Sub\nSub x_Other(q)\nEnd Sub',
			),
		).toEqual([]);
	});
});

describe('Implements', () => {
	const FACE =
		'Sub a(ByVal x As Long)\nEnd Sub\nFunction f() As Long\nEnd Function\nProperty Let p(v As Long)\nEnd Property';
	const A = 'Private Sub I_a(ByVal y As Long)\nEnd Sub\n';
	const F = 'Private Function I_f() As Long\nEnd Function\n';
	const P = 'Private Property Let I_p(ByVal v As Long)\nEnd Property\n';
	const impl = (body: string, face = FACE) =>
		errorsOf({ 'C:class': `Implements I\n${body}`, 'I:class': face });

	it('takes matching procedures, whatever the parameter names', () => {
		expect(impl(A + F + P)).toEqual([]);
	});

	it.each([
		['the kind', 'Private Sub I_f()\nEnd Sub\n', A + P],
		['the result', 'Private Function I_f() As String\nEnd Function\n', A + P],
		['the type', 'Private Sub I_a(ByVal y As String)\nEnd Sub\n', F + P],
		['the number', 'Private Sub I_a()\nEnd Sub\n', F + P],
		['the passing', 'Private Sub I_a(y As Long)\nEnd Sub\n', F + P],
	])('compares %s', (_, odd, rest) => {
		expect(impl(odd + rest)).toEqual([`C: ${MISMATCH} @2`]);
	});

	it('refuses an underscore in a public name of the interface', () => {
		const message = ['C: Bad interface for Implements: method has underscore in name @1'];
		expect(impl('Private Sub I_a_b()\nEnd Sub', 'Sub a_b()\nEnd Sub')).toEqual(message);
		expect(impl('', 'Private Sub a_b()\nEnd Sub')).toEqual([]);
	});

	it('refuses itself, a repetition and a standard module', () => {
		expect(errorsOf({ 'C:class': 'Implements C\nSub f()\nEnd Sub' })).toEqual([
			'C: Interface not valid for Implements @1',
		]);
		expect(errorsOf({ 'C:class': 'Implements I\nImplements I', 'I:class': '' })).toEqual([
			'C: Duplicate declaration in current scope: I @2',
		]);
		expect(errorsOf({ M: 'Implements I', 'I:class': 'Public x' })).toEqual([
			'M: Only valid in object module @1',
		]);
	});
});
