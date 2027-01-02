import { describe, expect, it } from 'vitest';
import type { CallOrIndex, Expression, Statement } from '../lang/index';
import { bindProgram, forEachStatement, type BoundProgram, type SourceModuleInput } from './index';

const std = (name: string, source: string): SourceModuleInput => ({
	name,
	kind: 'standard',
	source,
});
const cls = (name: string, source: string): SourceModuleInput => ({ name, kind: 'class', source });

/** Every statement of a procedure. */
function statements(program: BoundProgram, qualified: string): Statement[] {
	const group = program.findGroup(qualified);
	if (!group || group === 'ambiguous') throw new Error(`no ${qualified}`);
	const out: Statement[] = [];
	forEachStatement(group.any.declaration.body, (s) => out.push(s));
	return out;
}

const errors = (p: BoundProgram): string[] =>
	p.diagnostics.filter((d) => d.severity === 'error').map((d) => d.message);

describe('bindProgram', () => {
	it('resolves locals, parameters, module and Public variables, and the function result', () => {
		const p = bindProgram([
			std(
				'Module1',
				'Private m As Long\r\nFunction F(a)\r\nDim x As String\r\nx = a: m = 1: G = 2\r\nF = x\r\nEnd Function\r\n',
			),
			std('Module2', 'Public G As Integer\r\n'),
		]);
		expect(errors(p)).toEqual([]);
		const [, assignX, assignM, assignG, assignF] = statements(p, 'Module1.F');
		const kinds = [assignX, assignM, assignG, assignF].map((s) =>
			s?.kind === 'Assignment' ? p.binding(s.target)?.kind : undefined,
		);
		expect(kinds).toEqual(['variable', 'variable', 'variable', 'result']);
		const value = assignX?.kind === 'Assignment' ? p.binding(assignX.value) : undefined;
		expect(value?.kind).toBe('param');
		expect(p.typeOf((assignX as { target: Expression }).target)).toMatchObject({ name: 'String' });
	});

	it('tells array indexes, calls, library calls and run-time defaults apart', () => {
		const p = bindProgram([
			std(
				'M',
				'Function Sq(n)\r\nSq = n * n\r\nEnd Function\r\nSub Main()\r\nDim a(3) As Long, v As Variant, o As Object\r\na(1) = Sq(2) + Len("x")\r\nv = v(1)\r\nv = o(1)\r\nEnd Sub\r\n',
			),
		]);
		expect(errors(p)).toEqual([]);
		const body = statements(p, 'M.Main').filter((s) => s.kind === 'Assignment');
		const first = body[0] as Extract<Statement, { kind: 'Assignment' }>;
		expect(p.invocation(first.target)?.kind).toBe('index');
		const sum = first.value as Extract<Expression, { kind: 'Binary' }>;
		expect(p.invocation(sum.left)?.kind).toBe('call');
		expect(p.invocation(sum.right)).toMatchObject({ kind: 'library', entry: { name: 'Len' } });
		const second = body[1] as Extract<Statement, { kind: 'Assignment' }>;
		expect(p.invocation(second.value)?.kind).toBe('dynamic');
	});

	it('matches named, optional and ParamArray arguments and the passing form', () => {
		const p = bindProgram([
			std(
				'M',
				'Sub T(a As Long, Optional b)\r\nEnd Sub\r\nSub U(a As Long, ParamArray r())\r\nEnd Sub\r\nSub Main()\r\nDim x As Long\r\nT x\r\nT (x)\r\nT b:=1, a:=x + 1\r\nU x, 1, 2\r\nEnd Sub\r\n',
			),
		]);
		expect(errors(p)).toEqual([]);
		const calls = statements(p, 'M.Main').filter((s) => s.kind === 'Call');
		const site = (s: Statement | undefined) => {
			const inv = s ? p.invocation(s) : undefined;
			if (inv?.kind !== 'call') throw new Error('not a call');
			return inv.site;
		};
		const s1 = site(calls[0]);
		expect(s1.params.map((a) => a?.passing ?? null)).toEqual(['ref', null]);
		expect(site(calls[3]).rest).toHaveLength(2);
		expect(site(calls[1]).params[0]?.passing).toBe('temp');
		const s3 = site(calls[2]);
		expect(s3.params.map((a) => a?.passing ?? null)).toEqual(['temp', 'temp']);
	});

	it('reports compile errors in VBA wording', () => {
		const p = bindProgram([
			std(
				'M',
				'Option Explicit\r\nSub A(ByRef n As Long)\r\nEnd Sub\r\nSub B()\r\nDim i As Integer, i As Long\r\ny = 1\r\nNope 1\r\nA i\r\nGoTo Missing\r\nA\r\nExit Function\r\nEnd Sub\r\nProperty Get P()\r\nExit Sub\r\nExit Property\r\nEnd Property\r\n',
			),
		]);
		expect(errors(p)).toEqual([
			'Duplicate declaration in current scope: i',
			'Variable not defined: y',
			'Sub or Function not defined: Nope',
			'ByRef argument type mismatch: i',
			'Label not defined: Missing',
			'Argument not optional: n',
			'Exit Function not allowed in Sub or Property',
			'Exit Sub not allowed in Function or Property',
		]);
		expect(p.module('M')?.hasErrors).toBe(true);
	});

	it('binds With members, UDT fields and qualified names', () => {
		const p = bindProgram([
			std(
				'M',
				'Public Const K = 2\r\nType P\r\nX As Long\r\nEnd Type\r\nEnum E\r\nRed = 1\r\nEnd Enum\r\nSub Main()\r\nDim q As P\r\nWith q\r\n.X = E.Red + M.K + VBA.Len("a")\r\nEnd With\r\nEnd Sub\r\n',
			),
		]);
		expect(errors(p)).toEqual([]);
		const assign = statements(p, 'M.Main').find((s) => s.kind === 'Assignment');
		if (assign?.kind !== 'Assignment') throw new Error('no assignment');
		expect(p.binding(assign.target)?.kind).toBe('udtField');
		expect(p.withBlock(assign.target)?.subjectType.kind).toBe('udt');
		const sum = assign.value as Extract<Expression, { kind: 'Binary' }>;
		const inner = sum.left as Extract<Expression, { kind: 'Binary' }>;
		expect(p.binding(inner.left)?.kind).toBe('enumMember');
		expect(p.binding(inner.right)?.kind).toBe('const');
		expect(p.invocation(sum.right)).toMatchObject({ kind: 'library' });
	});

	it('describes class modules: default member, Implements, events and handlers', () => {
		const p = bindProgram([
			cls('CSource', 'Public Event Changed(ByVal n As Long)\r\n'),
			cls('IShape', 'Public Function Area() As Double\r\nEnd Function\r\n'),
			cls(
				'CSquare',
				'Implements IShape\r\nPublic Event Changed(ByVal n As Long)\r\nPrivate WithEvents other As CSource\r\nPublic Property Get Value() As Long\r\nAttribute Value.VB_UserMemId = 0\r\nValue = 1\r\nEnd Property\r\nPrivate Function IShape_Area() As Double\r\nEnd Function\r\nPrivate Sub other_Changed(ByVal n As Long)\r\nEnd Sub\r\n',
			),
		]);
		expect(errors(p)).toEqual([]);
		const m = p.module('CSquare');
		expect(m?.defaultMember?.name).toBe('Value');
		expect(m?.implements.map((i) => i.name)).toEqual(['IShape']);
		expect(m?.events.map((e) => e.name)).toEqual(['Changed']);
		expect(m?.eventHandlers.get('other')?.get('changed')?.name).toBe('other_Changed');
		expect(m?.variables[0]?.scope).toBe('instance');
	});

	it('leaves undeclared names to the host when a global object or document object exists', () => {
		const p = bindProgram(
			[
				{
					name: 'Sheet1',
					kind: 'document',
					source: 'Option Explicit\r\nSub Main()\r\nRange("A1") = Cells(1, 1)\r\nEnd Sub\r\n',
				},
			],
			{ documentObjects: ['Sheet1'], globalObject: true },
		);
		expect(errors(p)).toEqual([]);
		const assign = statements(p, 'Sheet1.Main')[0];
		if (assign?.kind !== 'Assignment') throw new Error('no assignment');
		const target = assign.target as CallOrIndex;
		expect(p.binding(target.target)).toMatchObject({
			kind: 'dynamic',
			name: 'Range',
			document: true,
		});
		expect(p.invocation(target)).toMatchObject({ kind: 'member', name: 'Range' });
		expect(p.module('Sheet1')?.procedures[0]?.facts.dynamic).toBe(true);
	});

	it('takes names that only a variable can have as variables beside a global object', () => {
		const source = [
			'DefInt N',
			'Sub Main()',
			'For i = 1 To 2: Next',
			'For Each v In Array(1): Next',
			's$ = "a": s = "b"',
			'n = 7 / 2',
			'x = 1',
			'Range("A1") = n2',
			'End Sub',
		].join('\n');
		const kinds = (globals: string[]): (string | undefined)[] => {
			const p = bindProgram([std('M', source)], { globalObject: true, globals });
			expect(errors(p)).toEqual([]);
			return statements(p, 'M.Main').flatMap((s) => {
				const target =
					s.kind === 'For'
						? s.counter
						: s.kind === 'ForEach'
							? s.element
							: s.kind === 'Assignment' && s.target.kind === 'Name'
								? s.target
								: null;
				return target ? [p.binding(target)?.kind] : [];
			});
		};
		const counters = ['implicit', 'implicit', 'implicit', 'implicit'];
		expect(kinds([])).toEqual([...counters, 'dynamic', 'dynamic']);
		expect(kinds(['Range'])).toEqual([...counters, 'implicit', 'dynamic']);
	});

	it('binds members of a class no class implements early, others late', () => {
		const p = bindProgram([
			cls(
				'CCounter',
				'Public Count As Long\r\nPublic Sub Add()\r\nCount = Count + 1\r\nEnd Sub\r\n',
			),
			cls('IShape', 'Public Function Area() As Double\r\nEnd Function\r\n'),
			cls(
				'CSquare',
				'Implements IShape\r\nPrivate Function IShape_Area() As Double\r\nEnd Function\r\n',
			),
			std(
				'M',
				'Sub Main()\r\nDim c As New CCounter, s As IShape\r\nc.Add\r\nDebug.Print c.Count, s.Area\r\nc.Nope\r\nEnd Sub\r\n',
			),
		]);
		expect(errors(p)).toEqual(['Method or data member not found: Nope']);
		const [, call, print] = statements(p, 'M.Main');
		if (call?.kind !== 'Call' || print?.kind !== 'Print') throw new Error('shape');
		expect(p.binding(call.callee)).toMatchObject({ kind: 'procedure', receiver: 'object' });
		const [count, area] = print.items.map((i) => i.value);
		expect(count && p.binding(count)).toMatchObject({ kind: 'member', name: 'Count' });
		expect(area && p.binding(area)).toMatchObject({ kind: 'member', name: 'Area' });
	});

	it('records typed Len, typed operands and shared writes', () => {
		const p = bindProgram([
			std(
				'M',
				'Private total As Long\r\nConst K = 1\r\nFunction Pure(ByVal a As Long, b As Long) As Long\r\nDim t As Long\r\nt = a + b + K\r\nPure = Len(t) + Len(a)\r\nEnd Function\r\nSub Writes()\r\ntotal = 1\r\nEnd Sub\r\nSub WritesParam(x As Long)\r\nx = 2\r\nEnd Sub\r\n',
			),
		]);
		expect(errors(p)).toEqual([]);
		const procs = p.module('M')?.procedures ?? [];
		expect(procs.map((x) => [x.name, x.facts.writesShared])).toEqual([
			['Pure', false],
			['Writes', true],
			['WritesParam', true],
		]);
		const [, assignT, assignPure] = statements(p, 'M.Pure');
		if (assignT?.kind !== 'Assignment' || assignPure?.kind !== 'Assignment')
			throw new Error('shape');
		const sum = assignT.value;
		if (sum.kind !== 'Binary' || sum.left.kind !== 'Binary') throw new Error('shape');
		expect(p.isTypedOperand(sum.right)).toBe(false);
		expect(p.isTypedOperand(sum.left.left)).toBe(true);
		const lens = assignPure.value;
		if (lens.kind !== 'Binary') throw new Error('shape');
		expect(p.invocation(lens.left)).toMatchObject({ kind: 'library', typedLength: 3 });
		expect(p.invocation(lens.right)).toMatchObject({ kind: 'library', typedLength: 3 });
	});

	it('reports Exit For and Exit Do outside their loops, and WithEvents in a standard module', () => {
		const p = bindProgram([
			std(
				'Module1',
				'Sub A()\r\r\nDim i As Long\r\r\nFor i = 1 To 2\r\r\nExit Do\r\r\nNext\r\r\nDo\r\r\nExit For\r\r\nLoop\r\r\nWhile True\r\r\nExit Do\r\r\nWend\r\r\nDo\r\r\nFor i = 1 To 2\r\r\nExit Do\r\r\nNext\r\r\nLoop\r\r\nEnd Sub\r\r\n',
			),
			std('Module2', 'Private WithEvents c As Collection\r\r\n'),
		]);
		expect(errors(p)).toEqual([
			'Exit Do not within Do...Loop',
			'Exit For not within For...Next',
			'Exit Do not within Do...Loop',
			'Only valid in object module',
		]);
	});

	it('marks a conversion of a statically typed argument', () => {
		const p = bindProgram([
			std(
				'Module1',
				'Sub A()\r\r\nDim d As Double, v\r\r\nv = CDate(d)\r\r\nv = CDate(v)\r\r\nv = CDate(3)\r\r\nEnd Sub\r\r\n',
			),
		]);
		const calls = statements(p, 'A')
			.filter((s) => s.kind === 'Assignment')
			.map((s) => p.invocation((s as { value: Expression }).value));
		expect(calls.map((c) => (c?.kind === 'library' ? c.typedArgument === true : null))).toEqual([
			true,
			false,
			true,
		]);
	});

	it('flags library functions that may return an object', () => {
		const p = bindProgram([
			std('Module1', 'Sub A()\r\r\nDim v\r\r\nv = IIf(True, 1, 2)\r\r\nEnd Sub\r\r\n'),
		]);
		const [call] = statements(p, 'A')
			.filter((s) => s.kind === 'Assignment')
			.map((s) => p.invocation((s as { value: Expression }).value));
		expect(call?.kind === 'library' && call.entry.mayReturnObject).toBe(true);
	});

	it('refuses a Let of a default member declared as an object into a String or Long', () => {
		const wrap = (type: string) =>
			cls(
				'W',
				`Public Property Get Item() As ${type}\r\nAttribute Item.VB_UserMemId = 0\r\nEnd Property\r\n`,
			);
		const use = (type: string, value = 'w') =>
			std('M', `Sub Main()\r\nDim w As New W, x As ${type}\r\nx = ${value}\r\nEnd Sub\r\n`);
		for (const inner of ['Object', 'W'])
			for (const type of ['String', 'Long'])
				expect(errors(bindProgram([wrap(inner), use(type)]))).toEqual(['Type mismatch']);
		expect(errors(bindProgram([wrap('Object'), use('Variant')]))).toEqual([]);
		expect(errors(bindProgram([wrap('Variant'), use('String')]))).toEqual([]);
		expect(errors(bindProgram([wrap('String'), use('String')]))).toEqual([]);
	});
});
