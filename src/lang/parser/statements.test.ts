import { describe, expect, it } from 'vitest';
import { body, show, statement, strip } from '../__fixtures__/helpers';
import type { Statement } from '../ast/statements';

const kinds = (statements: readonly Statement[]) => statements.map((s) => s.kind);

describe('assignment and calls', () => {
	it('parses Let, Set and implicit assignment', () => {
		expect(statement('x = 1')).toMatchObject({
			kind: 'Assignment',
			assignment: 'Let',
			explicitLet: false,
		});
		expect(statement('Let x = 1')).toMatchObject({
			kind: 'Assignment',
			assignment: 'Let',
			explicitLet: true,
		});
		const set = statement('Set r = ws.Range("A1")');
		expect(set).toMatchObject({ kind: 'Assignment', assignment: 'Set' });
		if (set.kind === 'Assignment') expect(show(set.value)).toBe('ws.Range("A1")');
		const index = statement('a(1, 2) = 3');
		if (index.kind === 'Assignment') expect(show(index.target)).toBe('a(1, 2)');
		const spaced = statement('a (1) = 3');
		if (spaced.kind === 'Assignment') expect(show(spaced.target)).toBe('a(1)');
		const date = statement('Date = #1/1/2000#');
		expect(date.kind).toBe('Assignment');
	});
	it('parses calls with and without Call', () => {
		const call = (line: string) => {
			const s = statement(line);
			if (s.kind !== 'Call') throw new Error(s.kind);
			return {
				callee: show(s.callee),
				args: s.args.map((a) => show(a.value)),
				explicit: s.explicitCall,
			};
		};
		expect(call('Call Foo(1, 2)')).toEqual({ callee: 'Foo', args: ['1', '2'], explicit: true });
		expect(call('Call Foo')).toEqual({ callee: 'Foo', args: [], explicit: true });
		expect(call('Foo 1, 2')).toEqual({ callee: 'Foo', args: ['1', '2'], explicit: false });
		expect(call('Foo')).toEqual({ callee: 'Foo', args: [], explicit: false });
		expect(call('Foo (1)')).toEqual({ callee: 'Foo', args: ['[1]'], explicit: false });
		expect(call('Foo(1)')).toEqual({ callee: 'Foo', args: ['[1]'], explicit: false });
		expect(call('Foo (1), 2')).toEqual({ callee: 'Foo', args: ['[1]', '2'], explicit: false });
		expect(call('Foo (1) + 2, 3')).toEqual({
			callee: 'Foo',
			args: ['(+ [1] 2)', '3'],
			explicit: false,
		});
		expect(call('Foo -1')).toEqual({ callee: 'Foo', args: ['(- 1)'], explicit: false });
		expect(call('ws.Range("A1").Select')).toEqual({
			callee: 'ws.Range("A1").Select',
			args: [],
			explicit: false,
		});
		expect(call('MsgBox "x", vbOKOnly, Title:="t"')).toEqual({
			callee: 'MsgBox',
			args: ['"x"', 'vbOKOnly', '"t"'],
			explicit: false,
		});
		expect(call('Foo , 2')).toEqual({ callee: 'Foo', args: ['_', '2'], explicit: false });
		expect(call('obj.Method .Name')).toEqual({
			callee: 'obj.Method',
			args: ['.Name'],
			explicit: false,
		});
		expect(call('Debug.Assert x > 0')).toEqual({
			callee: 'Debug.Assert',
			args: ['(> x 0)'],
			explicit: false,
		});
	});
	it('parses Mid$ assignment, LSet and RSet', () => {
		expect(strip(statement('Mid$(s, 2, 1) = "x"'))).toMatchObject({
			kind: 'MidAssignment',
			function: 'Mid',
			length: { value: 1 },
		});
		expect(statement('MidB(s, 2) = "x"')).toMatchObject({
			kind: 'MidAssignment',
			function: 'MidB',
			length: null,
		});
		expect(statement('LSet a = b').kind).toBe('LSet');
		expect(statement('RSet a = b').kind).toBe('RSet');
	});
});

describe('If', () => {
	it('parses block If with ElseIf and Else', () => {
		const s = statement('If a Then\n x = 1\nElseIf b Then\n x = 2\nElse\n x = 3\nEnd If');
		expect(s).toMatchObject({ kind: 'If', form: 'block' });
		if (s.kind !== 'If') return;
		expect(s.branches.map((b) => show(b.condition))).toEqual(['a', 'b']);
		expect(s.elseBody).toHaveLength(1);
		expect(statement('If a Then\nEndIf').kind).toBe('If');
	});
	it('parses single-line If with colon lists and Else', () => {
		const s = statement('If a Then x = 1: y = 2 Else x = 3: y = 4');
		if (s.kind !== 'If') throw new Error();
		expect(s.form).toBe('singleLine');
		expect(kinds(s.branches[0]?.body ?? [])).toEqual(['Assignment', 'Assignment']);
		expect(kinds(s.elseBody ?? [])).toEqual(['Assignment', 'Assignment']);
	});
	it('binds Else to the innermost single-line If', () => {
		const s = statement('If a Then If b Then x = 1 Else x = 2');
		if (s.kind !== 'If') throw new Error();
		expect(s.elseBody).toBeNull();
		const inner = s.branches[0]?.body[0];
		expect(inner).toMatchObject({ kind: 'If', form: 'singleLine' });
		if (inner?.kind === 'If') expect(inner.elseBody).toHaveLength(1);
	});
	it('reads a line number after Then as GoTo', () => {
		const s = statement('If a Then 100 Else 200');
		if (s.kind !== 'If') throw new Error();
		expect(s.branches[0]?.body[0]).toMatchObject({
			kind: 'GoTo',
			label: { name: '100', isLineNumber: true },
		});
		expect(s.elseBody?.[0]).toMatchObject({ kind: 'GoTo', label: { name: '200' } });
	});
	it('parses Exit Sub in a single-line If', () => {
		const s = statement('If x Is Nothing Then Exit Sub');
		if (s.kind === 'If')
			expect(s.branches[0]?.body[0]).toMatchObject({ kind: 'Exit', target: 'Sub' });
	});
});

describe('Select Case', () => {
	it('parses values, ranges, Is comparisons, lists and Case Else', () => {
		const s = statement(
			'Select Case n\nCase 1, 3 To 5\n a\nCase Is > 10, < 0\n b\nCase "x"\nCase Else\n c\nEnd Select',
		);
		if (s.kind !== 'SelectCase') throw new Error(s.kind);
		expect(s.cases.map((c) => c.tests.map((t) => t.kind))).toEqual([
			['CaseValue', 'CaseRange'],
			['CaseIs', 'CaseIs'],
			['CaseValue'],
		]);
		expect(s.cases[1]?.tests.map((t) => (t.kind === 'CaseIs' ? t.operator : ''))).toEqual([
			'>',
			'<',
		]);
		expect(s.elseBody).toHaveLength(1);
		expect(statement('Select Case True\nCase a > 1: x = 1\nEnd Select').kind).toBe('SelectCase');
	});
});

describe('loops', () => {
	it('parses For with Step and Next counters', () => {
		const s = statement('For i = 10 To 1 Step -1\n x = x + i\nNext i');
		expect(s).toMatchObject({ kind: 'For', sharedNext: false });
		if (s.kind === 'For') expect([show(s.step), show(s.nextCounter)]).toEqual(['(- 1)', 'i']);
	});
	it('closes two loops with Next j, i', () => {
		const statements = body('For i = 1 To 2\nFor j = 1 To 2\nx = i * j\nNext j, i\ny = 1');
		expect(kinds(statements)).toEqual(['For', 'Assignment']);
		const outer = statements[0];
		if (outer?.kind !== 'For') throw new Error();
		expect(outer).toMatchObject({ sharedNext: true });
		expect(show(outer.nextCounter)).toBe('i');
		expect(outer.body[0]).toMatchObject({ kind: 'For', sharedNext: false });
	});
	it('parses For Each', () => {
		const s = statement('For Each c In ws.UsedRange.Cells\n c.Value = 0\nNext');
		expect(s).toMatchObject({ kind: 'ForEach', nextCounter: null });
		if (s.kind === 'ForEach') expect(show(s.collection)).toBe('ws.UsedRange.Cells');
	});
	it('parses Do loops with conditions at either end', () => {
		expect(statement('Do While x < 5\n x = x + 1\nLoop')).toMatchObject({
			kind: 'DoLoop',
			condition: { mode: 'While', position: 'pre' },
		});
		expect(statement('Do Until x\nLoop')).toMatchObject({
			condition: { mode: 'Until', position: 'pre' },
		});
		expect(statement('Do\n x = x + 1\nLoop While x < 5')).toMatchObject({
			condition: { mode: 'While', position: 'post' },
		});
		expect(statement('Do\nLoop Until x')).toMatchObject({
			condition: { mode: 'Until', position: 'post' },
		});
		expect(statement('Do\n Exit Do\nLoop')).toMatchObject({ condition: null });
	});
	it('parses While/Wend and With', () => {
		expect(statement('While x\n x = x - 1\nWend').kind).toBe('While');
		const w = statement('With Sheets(1)\n .Name = "A"\n .Range("A1").Value = 1\nEnd With');
		if (w.kind !== 'With') throw new Error();
		expect(w.body.map((s) => (s.kind === 'Assignment' ? show(s.target) : ''))).toEqual([
			'.Name',
			'.Range("A1").Value',
		]);
	});
});

describe('jumps and error handling', () => {
	it('parses labels, line numbers, GoTo, GoSub and Return', () => {
		const statements = body('10 x = 1\nRetry: GoTo Retry\n GoSub Sub1\nSub1:\n Return\n20');
		expect(kinds(statements)).toEqual([
			'Label',
			'Assignment',
			'Label',
			'GoTo',
			'GoSub',
			'Label',
			'Return',
			'Label',
		]);
		expect(statements[0]).toMatchObject({ label: { name: '10', isLineNumber: true } });
		expect(statements[2]).toMatchObject({ label: { name: 'Retry', isLineNumber: false } });
	});
	it('parses On Error forms', () => {
		expect(statement('On Error GoTo Handler')).toMatchObject({
			kind: 'OnError',
			action: 'goto',
			label: { name: 'Handler' },
			local: false,
		});
		expect(statement('On Error Resume Next')).toMatchObject({ action: 'resumeNext' });
		expect(statement('On Error GoTo 0')).toMatchObject({ action: 'disable' });
		expect(statement('On Error GoTo -1')).toMatchObject({ action: 'clear' });
		expect(statement('On Local Error GoTo 100')).toMatchObject({
			local: true,
			label: { name: '100', isLineNumber: true },
		});
	});
	it('parses Resume forms and On ... GoTo/GoSub', () => {
		expect(statement('Resume')).toMatchObject({ kind: 'Resume', action: 'retry' });
		expect(statement('Resume 0')).toMatchObject({ action: 'retry' });
		expect(statement('Resume Next')).toMatchObject({ action: 'next' });
		expect(statement('Resume CleanUp')).toMatchObject({
			action: 'label',
			label: { name: 'CleanUp' },
		});
		expect(statement('On n GoTo a, b, 30')).toMatchObject({ kind: 'OnGoTo', gosub: false });
		expect(statement('On n GoSub a')).toMatchObject({ kind: 'OnGoTo', gosub: true });
	});
	it('parses Exit, Stop, End, Error and RaiseEvent', () => {
		for (const target of ['Do', 'For', 'Function', 'Property', 'Sub'])
			expect(statement(`Exit ${target}`)).toMatchObject({ kind: 'Exit', target });
		expect(statement('Stop').kind).toBe('Stop');
		expect(statement('End').kind).toBe('End');
		expect(statement('Error 13').kind).toBe('Error');
		expect(statement('RaiseEvent Changed(1, "a")')).toMatchObject({
			kind: 'RaiseEvent',
			name: { name: 'Changed' },
		});
		expect(statement('RaiseEvent Done')).toMatchObject({ kind: 'RaiseEvent', args: [] });
	});
});

describe('arrays and declarations in procedures', () => {
	it('parses ReDim [Preserve] with bounds and Erase', () => {
		const s = statement('ReDim Preserve a(1 To n, 3) As Long, b(5)');
		if (s.kind !== 'ReDim') throw new Error();
		expect(s.preserve).toBe(true);
		expect(s.clauses.map((c) => c.bounds.map((b) => `${show(b.lower)}..${show(b.upper)}`))).toEqual(
			[['1..n', '_..3'], ['_..5']],
		);
		expect(statement('Erase a, b')).toMatchObject({ kind: 'Erase' });
	});
	it('takes a member of an indexed object as the array of a ReDim', () => {
		for (const target of ['a(0).L', 'a(i, f(2)).B(1).L', '.B(1).L', 'a.B(1)(2).L']) {
			const s = statement(`ReDim ${target}(1 To n) As Long, c(5)`);
			if (s.kind !== 'ReDim') throw new Error();
			expect(s.clauses.map((c) => show(c.target))).toEqual([target, 'c']);
			expect(s.clauses.map((c) => c.bounds.length)).toEqual([1, 1]);
		}
	});
	it('parses local Dim, Static and Const', () => {
		expect(kinds(body('Dim a As Long\nStatic n As Integer\nConst PI As Double = 3.14'))).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
			'ConstDeclaration',
		]);
	});
});

describe('file and output statements', () => {
	it('parses Debug.Print separators, Spc and Tab', () => {
		const s = statement('Debug.Print "a"; b, Spc(2); Tab(10); Tab; c;');
		if (s.kind !== 'Print') throw new Error();
		expect(s.channel).toBe('debug');
		expect(s.items.map((i) => [i.form, show(i.value), i.separator])).toEqual([
			['value', '"a"', ';'],
			['value', 'b', ','],
			['spc', '2', ';'],
			['tab', '10', ';'],
			['tab', '_', ';'],
			['value', 'c', ';'],
		]);
		expect(statement('Debug.Print')).toMatchObject({ kind: 'Print', items: [] });
	});
	it('parses Open in every form', () => {
		expect(statement('Open path For Input As #1')).toMatchObject({
			kind: 'Open',
			mode: 'Input',
			access: null,
			lock: null,
		});
		expect(
			statement('Open p For Binary Access Read Write Lock Read Write As #f Len = 128'),
		).toMatchObject({
			mode: 'Binary',
			access: 'ReadWrite',
			lock: 'LockReadWrite',
		});
		expect(statement('Open p For Random Shared As 2')).toMatchObject({
			mode: 'Random',
			lock: 'Shared',
		});
		expect(statement('Open p For Append Access Write As #1')).toMatchObject({
			mode: 'Append',
			access: 'Write',
		});
	});
	it('parses the other file statements', () => {
		expect(statement('Close')).toMatchObject({ kind: 'Close', fileNumbers: [] });
		expect(statement('Close #1, #2').kind).toBe('Close');
		expect(statement('Print #1, "a"; b')).toMatchObject({ kind: 'Print', channel: 'file' });
		expect(statement('Print #1,')).toMatchObject({ kind: 'Print', items: [] });
		expect(statement('Write #1, a, "b"').kind).toBe('Write');
		expect(statement('Input #1, a, b')).toMatchObject({ kind: 'Input' });
		expect(statement('Line Input #1, s').kind).toBe('LineInput');
		expect(statement('Get #1, , rec')).toMatchObject({ kind: 'Get', recordNumber: null });
		expect(statement('Put #1, 5, rec')).toMatchObject({ kind: 'Put', recordNumber: { value: 5 } });
		expect(statement('Seek #1, 10').kind).toBe('Seek');
		expect(statement('Lock #1, 1 To 5')).toMatchObject({
			kind: 'Lock',
			from: { value: 1 },
			to: { value: 5 },
		});
		expect(statement('Unlock #1')).toMatchObject({ kind: 'Unlock', from: null, to: null });
		expect(statement('Width #1, 80').kind).toBe('Width');
		expect(statement('Name "a.txt" As "b.txt"').kind).toBe('Name');
	});
	it('keeps members named like file statements as calls and assignments', () => {
		expect(statement('wb.Close False').kind).toBe('Call');
		expect(statement('Name = "x"').kind).toBe('Assignment');
		expect(statement('Error.Description = 1').kind).toBe('Assignment');
	});
});

describe('separators and spans', () => {
	it('splits colon-separated statements', () => {
		expect(kinds(body('a = 1: b = 2: Call c'))).toEqual(['Assignment', 'Assignment', 'Call']);
	});
	it('gives statements line and column spans', () => {
		const [first, second] = body('  x = 1\n  If y Then\n  End If');
		expect(first?.span).toMatchObject({
			start: { line: 2, column: 3 },
			end: { line: 2, column: 8 },
		});
		expect(second?.span).toMatchObject({
			start: { line: 3, column: 3 },
			end: { line: 4, column: 9 },
		});
	});
});
