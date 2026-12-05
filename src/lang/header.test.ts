import { describe, expect, it } from 'vitest';
import { parseOk } from './__fixtures__/helpers';
import { parseModule } from './parse';

const CLASS = `VERSION 1.0 CLASS
BEGIN
  MultiUse = -1  'True
END
Attribute VB_Name = "Counter"
Attribute VB_GlobalNameSpace = False
Attribute VB_Creatable = False
Attribute VB_PredeclaredId = False
Attribute VB_Exposed = False
Option Explicit
Private m As Long
`;

const FORM = `VERSION 5.00
Begin {C62A69F0-16DC-11CE-9E98-00AA00574A4F} UserForm1
   Caption         =   "Pick 'one'"
   ClientHeight    =   3015
   OleObjectBlob   =   "UserForm1.frx":0000
   StartUpPosition =   1  'CenterOwner
End
Attribute VB_Name = "UserForm1"
Attribute VB_Base = "0{12345678-0000-0000-0000-000000000000}{87654321-0000-0000-0000-000000000000}"
Private Sub UserForm_Initialize()
End Sub
`;

describe('module headers', () => {
	it('reads an exported class header', () => {
		const module = parseOk(CLASS);
		expect(module.header).toMatchObject({
			version: '1.0',
			isClass: true,
			block: { type: null, name: null, properties: [{ name: 'MultiUse', value: '-1' }] },
		});
		expect(module).toMatchObject({ moduleKind: 'class', name: 'Counter' });
		expect(module.members.filter((m) => m.kind === 'AttributeStatement')).toHaveLength(5);
		expect(module.members.at(-1)?.span.start.line).toBe(11);
	});
	it('reads an exported form header', () => {
		const module = parseOk(FORM);
		expect(module.header?.block).toMatchObject({
			type: '{C62A69F0-16DC-11CE-9E98-00AA00574A4F}',
			name: 'UserForm1',
			properties: [
				{ name: 'Caption', value: '"Pick \'one\'"' },
				{ name: 'ClientHeight', value: '3015' },
				{ name: 'OleObjectBlob', value: '"UserForm1.frx":0000' },
				{ name: 'StartUpPosition', value: '1' },
			],
		});
		expect(module.moduleKind).toBe('form');
	});
	it('reads nested control blocks', () => {
		const module = parseOk(
			'VERSION 5.00\nBegin VB.Form F\n  Begin VB.CommandButton B\n    Caption = "OK"\n    BeginProperty Font\n      Name = "Arial"\n    EndProperty\n  End\nEnd\n',
		);
		expect(module.header?.block?.children[0]).toMatchObject({
			type: 'VB.CommandButton',
			name: 'B',
			properties: [{ name: 'Caption' }],
			children: [{ type: 'Property', name: 'Font' }],
		});
	});
	it('infers module kinds from module stream attributes', () => {
		expect(parseOk('Attribute VB_Name = "Module1"\nSub A()\nEnd Sub').moduleKind).toBe('standard');
		expect(
			parseOk(
				'Attribute VB_Name = "ThisWorkbook"\nAttribute VB_Base = "0{00020819-0000-0000-C000-000000000046}"\nAttribute VB_PredeclaredId = True',
			).moduleKind,
		).toBe('document');
		expect(
			parseOk('Attribute VB_Name = "Class1"\nAttribute VB_PredeclaredId = False').moduleKind,
		).toBe('class');
		expect(parseOk('Sub A()\nEnd Sub', { moduleKind: 'document' }).moduleKind).toBe('document');
	});
	it('reports an unterminated header block', () => {
		expect(
			parseModule('VERSION 1.0 CLASS\nBEGIN\n  MultiUse = -1\n').diagnostics.map((d) => d.message),
		).toEqual(['Expected: End']);
	});
});
