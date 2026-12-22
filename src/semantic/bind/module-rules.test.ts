import { describe, expect, it } from 'vitest';
import { bindProgram } from '../index';

type Kind = 'standard' | 'class' | 'document' | 'form';
const errors = (source: string, kind: Kind = 'standard', basic = false) =>
	bindProgram([{ name: 'M', kind, source, basic }]).diagnostics.map(
		(d) => `${d.span.start.line} ${d.message}`,
	);
const PROC = 'Sub T()\nEnd Sub\n';
const AFTER = 'Only comments may appear after End Sub, End Function, or End Property';

describe('Option statements', () => {
	it.each([
		'Option Base 1\nOption Base 0',
		'Option Explicit\nOption Explicit',
		'Option Compare Text\nOption Compare Binary',
		'Option Private Module\nOption Private Module',
	])('come once: %j', (source) => expect(errors(source)).toEqual(['2 Duplicate Option statement']));
	it('accepts one of each, in any order, also after a declaration', () => {
		expect(
			errors(
				'Attribute VB_Name = "M"\nOption Compare Text\nOption Private Module\nOption Base 1\nDim a(3)\nOption Explicit',
			),
		).toEqual([]);
		expect(errors('Dim a(), b\nOption Base 1\nDim c(2)')).toEqual([]);
		expect(errors('#If Win64 Then\nOption Base 1\n#Else\nOption Base 1\n#End If')).toEqual([]);
	});
	it('wants Option Base before the arrays', () => {
		expect(errors('Dim a(5)\nOption Base 1')).toEqual(['2 Array already dimensioned']);
	});
	it('keeps Option Private Module out of object modules', () => {
		const message = '1 Option Private Module not permitted in object module';
		for (const kind of ['class', 'document', 'form'] as const)
			expect(errors('Option Private Module', kind)).toEqual([message]);
	});
});

describe('Def statements', () => {
	it('name each letter once', () => {
		expect(errors('DefInt A-K\nDefStr K-M')).toEqual(['2 Duplicate Deftype statement']);
		expect(errors('DefObj K\nDefVar A-Z')).toEqual(['2 Duplicate Deftype statement']);
		expect(errors('DefInt A-K, X\nDefStr L-M\nDefObj Z')).toEqual([]);
	});
	it('precede the variables', () => {
		expect(errors('Dim a\nDefInt A-K')).toEqual(['2 Deftype statements must precede declarations']);
		expect(errors('DefInt A-K\nOption Explicit\nDim a')).toEqual([]);
	});
});

describe('declarations after a procedure', () => {
	it.each([
		'Dim x As Long',
		'Private Type B\nx As Long\nEnd Type',
		'Const k = 5',
		'Private Enum E\nA\nEnd Enum',
		'Option Explicit',
		'DefInt A-Z',
	])('refuses %j', (source) => expect(errors(PROC + source)).toEqual([`3 ${AFTER}`]));
	it('accepts comments, directives, attributes and procedures', () => {
		expect(
			errors(
				`${PROC}' Dim x\n#If VBA7 Then\nSub U()\nAttribute U.VB_Description = "u"\nEnd Sub\n#End If\nRem done\n`,
			),
		).toEqual([]);
	});
	it('says nothing about a module that did not parse', () => {
		expect(errors('Sub T()\nEnd Function\nDim x\nEnd Sub')).not.toContain(`3 ${AFTER}`);
	});
});

describe('Friend', () => {
	it('belongs to object modules', () => {
		expect(errors('Friend Sub T()\nEnd Sub')).toEqual(['1 Only valid in object module']);
		for (const kind of ['class', 'document', 'form'] as const)
			expect(errors('Friend Sub T()\nEnd Sub', kind)).toEqual([]);
	});
});

it('leaves plain Basic as it is', () => {
	expect(
		errors(
			`Option Base 1\nOption Base 1\nDim a(2)\nDefInt A\nDefInt A\n${PROC}Dim x`,
			'standard',
			true,
		),
	).toEqual([]);
});

it('checks many repeated statements within the diagnostic cap', () => {
	expect(errors('DefInt A-Z\n'.repeat(20_000))).toHaveLength(1000);
});
