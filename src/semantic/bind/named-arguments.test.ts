import { describe, expect, it } from 'vitest';
import { bindProgram } from '../index';

const PROCEDURES = `
Sub F(a, Optional b)
End Sub
Sub P(a, ParamArray r())
End Sub`;
const errors = (line: string, basic = false) =>
	bindProgram([
		{ name: 'M', kind: 'standard', source: `Sub T()\n${line}\nEnd Sub${PROCEDURES}`, basic },
	]).diagnostics.map((d) => d.message);
const TWICE = 'Named argument already specified';

describe('named arguments', () => {
	it.each([
		['F a:=1, a:=2', `${TWICE}: a`],
		['F 1, A:=2', `${TWICE}: A`],
		['x = Left("abc", 1, Length:=2)', `${TWICE}: Length`],
		['x = Format(expression:=1, expression:=2)', `${TWICE}: expression`],
	])('give a parameter once: %s', (line, message) => expect(errors(line)).toEqual([message]));
	it.each([
		'F 1, b:=2',
		'F b:=1, a:=2',
		'x = InStr("abc", "b")',
		'x = InStr("abc", String2:="b")',
		'x = InStr(1, "abc", String2:="b")',
		'x = InStr(1, String1:="abc", String2:="b")',
		'x = InStr("abc", "b", Start:=2)',
		'Dim o As Object: o.Foo 1, a:=1, a:=2',
	])('accepts %s', (line) => expect(errors(line)).toEqual([]));
	it('are not for a procedure with a ParamArray', () => {
		const message = 'A procedure with a ParamArray argument cannot be called with named arguments';
		expect(errors('P a:=1')).toEqual([message]);
		expect(errors('P 1, r:=1')).toEqual([message]);
		expect(errors('P 1, , 2')).toEqual([]);
	});
	it('are not for array indexes', () => {
		expect(errors('Dim a(3): x = a(i:=1)')).toEqual(['Named arguments not allowed']);
		expect(errors('Dim a(3): a(i:=1) = 2')).toEqual(['Named arguments not allowed']);
		expect(errors('Dim v, o As Object: x = v(i:=1): x = o(i:=1)')).toEqual([]);
	});
	it('stay as they are in plain Basic', () => {
		for (const line of ['F a:=1, a:=2', 'P a:=1', 'Dim a(3): x = a(i:=1)'])
			expect(errors(line, true)).toEqual([]);
	});
});

describe('names that are not what the statement needs', () => {
	it('names the Sub, the event and the line', () => {
		expect(errors('F = 237')).toEqual(['Expected Function or variable']);
		expect(errors('RaiseEvent Zork')).toEqual(['Event not found: Zork']);
		for (const line of ['GoTo 0', 'GoSub 0', 'On 1 GoTo 0'])
			expect(errors(line)).toEqual(['Label not defined: 0']);
		for (const line of ['On Error GoTo 0', 'On Error GoTo -1', 'Resume 0', 'GoTo 0\n0 x = 1'])
			expect(errors(line)).toEqual([]);
	});
});
