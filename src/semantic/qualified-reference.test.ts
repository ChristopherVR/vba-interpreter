import { describe, expect, it } from 'vitest';
import { bindProgram } from './index';

function bind(body: string, extra = '', local = '') {
	const program = bindProgram([
		{
			name: 'State',
			kind: 'standard',
			source: `Option Explicit
Public counter As Long
Public items(1 To 2) As Long
${extra}
Public Sub Bump(ByRef n As Long)
 n=n+1
End Sub
Public Sub ChangeAll(ByRef data() As Long)
 data(1)=0
End Sub`,
		},
		{
			name: 'Arithmetic',
			kind: 'standard',
			source: `Option Explicit
${local}
Sub Main()
${body}
End Sub`,
		},
	]);
	const main = program.module('Arithmetic')!.groups.get('main')!.method!;
	const args = main.declaration.body
		.filter((s) => s.kind === 'Call')
		.map((s) => {
			const call = program.invocation(s);
			if (call?.kind !== 'call') throw new Error('expected procedure call');
			return call.site.params[0]!;
		});
	const using = program.module('State')!.variables;
	return { program, main, args, counter: using[0]!, items: using[1]! };
}

describe('qualified references', () => {
	it('matches qualified and imported names to the same storage and preserves forced evaluation', () => {
		const { program, args, counter, main } = bind(`State.Bump State.counter
State.Bump counter
State.Bump (State.counter)
Call State.Bump(State.counter)
Call State.Bump((State.counter))
State.Bump n:=sTaTe.CoUnTeR`);
		expect(program.diagnostics).toEqual([]);
		expect(args.map((a) => a.passing)).toEqual(['ref', 'ref', 'temp', 'ref', 'temp', 'ref']);
		for (const a of args.filter((a) => a.passing === 'ref')) {
			const binding = program.binding(a.expression!);
			expect(binding?.kind === 'variable' && binding.symbol).toBe(counter);
		}
		expect(main.facts.writesShared).toBe(true);
		expect(counter.usage).toMatchObject({ read: true, passedByRef: true, partWritten: false });
	});

	it('tracks a qualified write even when the local name shadows the declaration', () => {
		const { program, args, main, counter } = bind('Dim counter As Long\nState.Bump State.counter');
		expect(program.diagnostics).toEqual([]);
		expect(args[0]?.passing).toBe('ref');
		expect(counter.usage.passedByRef).toBe(true);
		expect(main.locals[0]?.usage.passedByRef).toBe(false);
	});

	it('tracks writes through an indexed cell separately from whole-array references', () => {
		const indexed = bind('State.Bump State.items(1)\nState.Bump (State.items(1))');
		expect(indexed.program.diagnostics).toEqual([]);
		expect(indexed.args.map((a) => a.passing)).toEqual(['ref', 'temp']);
		expect(indexed.items.usage).toMatchObject({ partWritten: true, passedByRef: false });
		const all = bind('State.ChangeAll State.items\nState.ChangeAll State.items()');
		expect(all.program.diagnostics).toEqual([]);
		expect(all.args.map((a) => a.passing)).toEqual(['ref', 'ref']);
		expect(all.args.map((a) => a.expression?.kind)).toEqual(['MemberAccess', 'MemberAccess']);
		expect(all.items.usage).toMatchObject({ passedByRef: true, partWritten: false });
	});

	it('does not make constants, function results or properties writable', () => {
		const { program, args, counter } = bind(
			'State.Bump State.K\nState.Bump State.ReadCounter()\nState.Bump State.Counted',
			'Public Const K As Long=1\nPublic Function ReadCounter() As Long\nEnd Function\nPublic Property Get Counted() As Long\nEnd Property',
		);
		expect(program.diagnostics).toEqual([]);
		expect(args.map((a) => a.passing)).toEqual(['temp', 'temp', 'temp']);
		expect(counter.usage.passedByRef).toBe(false);
	});

	it.each([
		['State.Bump State.wrong', 'Public wrong As Integer'],
		['State.Bump State.wrong(1)', 'Public wrong(3) As Integer'],
		['State.ChangeAll State.wrong', 'Public wrong(3) As Integer'],
	])('reports mismatched references at the member in %s', (body, decl) => {
		const { program } = bind(body, decl);
		expect(program.diagnostics).toMatchObject([
			{
				code: 'byref-argument-type-mismatch',
				module: 'Arithmetic',
				message: 'ByRef argument type mismatch: wrong',
				span: { start: { column: body.indexOf('wrong') + 1 } },
			},
		]);
	});

	it('keeps Private storage inaccessible through an external qualifier', () => {
		const { program } = bind('State.Bump State.secret', 'Private secret As Long');
		expect(program.diagnostics.map((d) => d.code)).toEqual(['method-or-data-member-not-found']);
	});
});
