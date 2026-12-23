import { describe, expect, it } from 'vitest';
import { parseOk } from '../__fixtures__/helpers';
import type { ModuleMember } from '../ast/declarations';
import { parseModule } from '../parse';

const names = (members: readonly ModuleMember[]) =>
	members.flatMap((m) =>
		m.kind === 'DeclareStatement' || m.kind === 'ProcedureDeclaration'
			? [m.name.name]
			: m.kind === 'VariableDeclaration'
				? m.declarators.map((d) => d.name.name)
				: [],
	);

const PLATFORM = `#If VBA7 And Win64 Then
Private Declare PtrSafe Function A Lib "k" () As LongPtr
#ElseIf VBA7 Then
Private Declare PtrSafe Function B Lib "k" () As Long
#ElseIf Mac Then
  this is not VBA at all (
#Else
Private Declare Function C Lib "k" () As Long
#End If`;

describe('conditional compilation ([MS-VBAL] 3.4)', () => {
	it('keeps only the branch the default constants select', () => {
		const module = parseOk(PLATFORM);
		expect(names(module.members)).toEqual(['A']);
		expect(module.directives.map((d) => [d.directive, d.value])).toEqual([
			['If', -1],
			['ElseIf', null],
			['ElseIf', null],
			['Else', null],
			['EndIf', null],
		]);
		expect(module.inactiveRanges.map((r) => [r.start.line, r.end.line])).toEqual([
			[4, 4],
			[6, 6],
			[8, 8],
		]);
	});
	it('takes constant overrides, booleans included', () => {
		expect(names(parseOk(PLATFORM, { constants: { Win64: false } }).members)).toEqual(['B']);
		expect(names(parseOk(PLATFORM, { constants: { vba7: 0, VBA6: true } }).members)).toEqual(['C']);
	});
	// Observed on desktop Excel 16.0.20625: #Const may redefine built-in constants such as Mac,
	// VBA7 and Win64 for the module.
	it('allows #Const to redefine built-in conditional constants', () => {
		expect(names(parseOk('#Const Mac = 1\n#If Mac Then\nDim a\n#End If').members)).toEqual(['a']);
		expect(
			names(parseOk('#Const VBA7 = 0\n#If VBA7 Then\nDim a\n#Else\nDim b\n#End If').members),
		).toEqual(['b']);
		expect(
			names(parseOk('#Const Win64 = 0\n#If Win64 Then\nDim a\n#Else\nDim b\n#End If').members),
		).toEqual(['b']);
	});
	it('does not report errors in inactive code', () => {
		const result = parseModule(PLATFORM, { constants: { VBA7: false, Mac: true } });
		expect(result.diagnostics.length).toBeGreaterThan(0);
		expect(parseModule(PLATFORM).diagnostics).toEqual([]);
	});
	it('evaluates #Const with expressions and nested #If', () => {
		const module = parseOk(`#Const DEBUG_MODE = 1
#Const LEVEL = DEBUG_MODE * 2 + 1
#If LEVEL >= 3 Then
  #If DEBUG_MODE = 0 Then
Dim a
  #Else
Dim b
  #End If
#Else
  #Const NEVER = 1
Dim c
#End If
#If NEVER Then
Dim d
#End If`);
		expect(names(module.members)).toEqual(['b']);
		expect(module.directives[1]).toMatchObject({ directive: 'Const', name: 'LEVEL', value: 3 });
	});
	it('supports strings, comparisons and functions in conditions', () => {
		expect(
			names(
				parseOk(
					'#Const V = "7.1"\n#If V = "7.1" And Len(V) = 3 And CInt(V) = 7 Then\nDim yes\n#End If',
				).members,
			),
		).toEqual(['yes']);
	});
	it('applies inside procedures', () => {
		const module = parseOk(
			'Sub A()\n#If Win64 Then\n  x = 64\n#Else\n  x = 32 +\n#End If\nEnd Sub',
		);
		expect(module.members[0]).toMatchObject({
			body: [{ kind: 'Assignment', value: { value: 64 } }],
		});
	});
	it('reports unbalanced and invalid directives', () => {
		const messages = (source: string) => parseModule(source).diagnostics.map((d) => d.message);
		expect(messages('#If True Then\nDim a')).toEqual(['#If block without #End If']);
		expect(messages('#End If')).toEqual(['#End If without #If']);
		expect(messages('#Else')).toEqual(['#Else without #If']);
		expect(messages('#If 1 Then\n#Else\n#ElseIf 2 Then\n#End If')).toEqual(['#ElseIf without #If']);
		expect(messages('#If 1 / 0 Then\n#End If')).toEqual(['Division by zero']);
		expect(messages('#If Foo() Then\n#End If')).toEqual(['Constant expression required']);
		expect(messages('#If x\n#End If')).toEqual(['Expected: Then']);
	});
});

describe('conditional compilation as the VBA editor reads it (Office probes)', () => {
	/** The value the last active assignment gives x, and the messages. */
	const run = (lines: string) => {
		const { module, diagnostics } = parseModule(`Sub T()\nx = "none"\n${lines}\nEnd Sub`);
		const member = module.members[0];
		const last = member?.kind === 'ProcedureDeclaration' ? member.body.at(-1) : undefined;
		const value =
			last?.kind === 'Assignment' && 'value' in last.value ? last.value.value : undefined;
		return { value, messages: diagnostics.map((d) => d.message) };
	};
	const branch = (condition: string) => run(`#If ${condition} Then\nx = 1\n#Else\nx = 0\n#End If`);

	it('reads #Else followed by anything as a branch that is never compiled', () => {
		expect(run('#If False Then\nx = 1\n#Else If True Then\nx = 2\n#End If')).toEqual({
			value: 'none',
			messages: [],
		});
		expect(
			run('#If False Then\nx = 1\n#Else Foo\nx = 2\n#ElseIf True Then\nx = 3\n#End If'),
		).toEqual({
			value: 3,
			messages: [],
		});
		expect(run('#If False Then\nx = 1\n#Else If True Then\nx = 2\n#Else\nx = 3\n#End If')).toEqual({
			value: 3,
			messages: [],
		});
	});
	it('reports #Else followed by anything after a taken branch as a Syntax error', () => {
		expect(run('#If True Then\nx = 1\n#Else If True Then\nx = 2\n#End If').messages).toEqual([
			'Syntax error',
		]);
		expect(
			run('#If False Then\nx = 1\n#ElseIf True Then\nx = 2\n#Else Foo\nx = 3\n#End If').messages,
		).toEqual(['Syntax error']);
	});
	it('reads #EndIf as #End If', () => {
		expect(run('#If False Then\nx = 1\n#EndIf')).toEqual({ value: 'none', messages: [] });
	});
	it('rounds CInt, CLng and CByte half to even', () => {
		expect(branch('CInt(2.5) = 2 And CLng(3.5) = 4 And CByte(0.5) = 0').value).toBe(1);
		expect(run('#Const A = 2.5\n#If CInt(A) = 2 Then\nx = 1\n#End If').value).toBe(1);
	});
	it('compares an undefined constant with a string as text, and typed values as numbers', () => {
		expect(branch('Undefined = ""')).toEqual({ value: 0, messages: [] });
		expect(branch('Undefined = 0')).toEqual({ value: 1, messages: [] });
		expect(branch('Undefined = "0"')).toEqual({ value: 1, messages: [] });
		expect(branch('Undefined > "/"')).toEqual({ value: 1, messages: [] });
		expect(branch('Len(Undefined) = 1')).toEqual({ value: 1, messages: [] });
		expect(branch('"1" = 1')).toEqual({ value: 1, messages: [] });
		expect(run('#Const A = "5"\n#If A + 1 = 6 Then\nx = 1\n#End If').value).toBe(1);
		expect(branch('"" = 0').messages).toEqual(['Type mismatch']);
		expect(branch('"abc" = 0').messages).toEqual(['Type mismatch']);
	});
});
