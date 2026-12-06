// Procedure facts the executors rely on: every form of write to storage another activation sees
// (writesShared), and values that may run code implicitly (mayCallDefault, implicitCalls).
import { describe, expect, it } from 'vitest';
import type { Expression, Statement } from '../lang/index';
import { bindProgram, forEachStatement, type BoundProgram, type SourceModuleInput } from './index';

const std = (name: string, source: string): SourceModuleInput => ({
	name,
	kind: 'standard',
	source: source.replace(/\r?\n/g, '\r\n'),
});
const cls = (name: string, source: string): SourceModuleInput => ({
	name,
	kind: 'class',
	source: source.replace(/\r?\n/g, '\r\n'),
});

function proc(p: BoundProgram, name: string) {
	const g = p.findGroup(name);
	if (!g || g === 'ambiguous') throw new Error(`no ${name}`);
	return g.any;
}

const CLASS = cls(
	'C1',
	'Public Event Ping(n As Long)\nPublic Property Get Value() As Long\nAttribute Value.VB_UserMemId = 0\nEnd Property\nPublic Sub Fire()\n  Dim n As Long\n  RaiseEvent Ping(n)\nEnd Sub\n',
);

describe('writesShared', () => {
	const cases: [string, string, boolean][] = [
		['a local only', 'Sub T()\n  Dim x As Long\n  x = 1\nEnd Sub', false],
		['a module variable', 'Dim m As Long\nSub T()\n  m = 1\nEnd Sub', true],
		['a ByRef parameter', 'Sub T(x As Long)\n  x = 1\nEnd Sub', true],
		['a ByVal parameter', 'Sub T(ByVal x As Long)\n  x = 1\nEnd Sub', false],
		['a Static local', 'Sub T()\n  Static s As Long\n  s = s + 1\nEnd Sub', true],
		['an element of a module array', 'Dim a(3) As Long\nSub T()\n  a(1) = 1\nEnd Sub', true],
		['an object member', 'Sub T(ByVal o As Object)\n  o.X = 1\nEnd Sub', true],
		[
			'a default-member Let through a Variant index',
			'Sub T()\n  Dim v As Variant\n  Set v = New C1\n  v(1) = 5\nEnd Sub',
			true,
		],
		[
			'a Let to an object variable',
			'Sub T()\n  Dim o As C1\n  Set o = New C1\n  o = 5\nEnd Sub',
			true,
		],
	];
	for (const [what, source, expected] of cases)
		it(`${expected ? 'sees' : 'ignores'} ${what}`, () => {
			const p = bindProgram([std('Module1', `${source}\n`), CLASS]);
			expect(proc(p, 'Module1.T').facts.writesShared).toBe(expected);
		});

	it('records a local passed to a late-bound member or to RaiseEvent as passed ByRef', () => {
		const p = bindProgram([
			std('Module1', 'Sub T(ByVal o As Object)\n  Dim x As Long\n  o.Bump x\nEnd Sub\n'),
			CLASS,
		]);
		expect(proc(p, 'Module1.T').locals[0]?.usage.passedByRef).toBe(true);
		expect(proc(p, 'C1.Fire').locals[0]?.usage.passedByRef).toBe(true);
	});
});

describe('implicit calls', () => {
	it('marks values that may read a default member, not values passed as objects', () => {
		const p = bindProgram([
			std(
				'Module1',
				'Sub Take(ByVal v As Variant)\nEnd Sub\nSub T()\n  Dim o As C1, v, n As Long\n  Set o = New C1\n  Set v = o\n  Take o\n  n = o + 1\nEnd Sub\n',
			),
			CLASS,
		]);
		const t = proc(p, 'Module1.T');
		const body: Statement[] = [];
		forEachStatement(t.declaration.body, (s) => body.push(s));
		const assigns = body.filter((s) => s.kind === 'Assignment') as unknown as {
			value: Expression;
		}[];
		const [setO, setV, letN] = assigns;
		expect(p.mayCallDefault((setV as { value: Expression }).value)).toBe(false);
		expect(p.mayCallDefault((setO as { value: Expression }).value)).toBe(false);
		const sum = (letN as { value: Expression }).value;
		if (sum.kind !== 'Binary') throw new Error('shape');
		expect(p.mayCallDefault(sum.left)).toBe(true);
		expect(p.mayCallDefault(sum.right)).toBe(false);
		expect(t.facts.implicitCalls).toBe(true);
		expect([...t.facts.callees].map((c) => c.qualifiedName)).toContain('C1.Value');
	});

	it('leaves a procedure of typed scalars without implicit calls', () => {
		const p = bindProgram([
			std('Module1', 'Function F(ByVal a As Long) As Long\n  F = a * 2\nEnd Function\n'),
		]);
		expect(proc(p, 'F').facts.implicitCalls).toBe(false);
	});

	it('does not count the result of a library function that never returns an object', () => {
		const p = bindProgram([
			std('Module1', 'Function F(ByVal s As String) As Boolean\n  F = Len(s) > 3\nEnd Function\n'),
		]);
		expect(proc(p, 'F').facts.implicitCalls).toBe(false);
	});

	it('counts a default-member Let, with the class default Let as a callee', () => {
		const withLet = cls(
			'C2',
			'Public Property Get Value() As Long\nAttribute Value.VB_UserMemId = 0\nEnd Property\nPublic Property Let Value(ByVal x As Long)\nAttribute Value.VB_UserMemId = 0\nEnd Property\n',
		);
		const p = bindProgram([
			std(
				'Module1',
				'Sub P(ByVal o As Object)\n  o = 3\nEnd Sub\nSub Q(ByVal c As C2)\n  c = 3\nEnd Sub\n',
			),
			withLet,
		]);
		expect(proc(p, 'Module1.P').facts.implicitCalls).toBe(true);
		const q = proc(p, 'Module1.Q').facts;
		expect(q.implicitCalls).toBe(true);
		expect([...q.callees].map((c) => `${c.qualifiedName} ${c.kind}`)).toContain(
			'C2.Value PropertyLet',
		);
	});
});
