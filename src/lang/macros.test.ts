import { describe, expect, it } from 'vitest';
import { listProcedures } from './macros';

const STANDARD = `Attribute VB_Name = "Module1"
Sub Visible()
End Sub
Public Sub AlsoVisible()
End Sub
Private Sub Hidden()
End Sub
Sub WithArgs(ByVal x As Long, Optional y)
End Sub
Function NotAMacro() As Long
End Function
Sub Auto_Open()
End Sub
Sub AutoExec()
End Sub
`;

describe('listProcedures', () => {
	it('lists procedures with their signatures', () => {
		const list = listProcedures(STANDARD);
		expect(list.map((p) => [p.name, p.kind, p.scope, p.isMacro])).toEqual([
			['Visible', 'Sub', 'Public', true],
			['AlsoVisible', 'Sub', 'Public', true],
			['Hidden', 'Sub', 'Private', false],
			['WithArgs', 'Sub', 'Public', false],
			['NotAMacro', 'Function', 'Public', false],
			['Auto_Open', 'Sub', 'Public', true],
			['AutoExec', 'Sub', 'Public', true],
		]);
		expect(list[3]?.parameters).toEqual([
			{
				name: 'x',
				optional: false,
				passing: 'ByVal',
				paramArray: false,
				isArray: false,
				type: 'Long',
				hasDefault: false,
			},
			{
				name: 'y',
				optional: true,
				passing: 'ByRef',
				paramArray: false,
				isArray: false,
				type: null,
				hasDefault: false,
			},
		]);
		expect(list[4]).toMatchObject({
			returnType: 'Long',
			nameSpan: { start: { line: 10, column: 10 } },
		});
	});
	it('flags auto macros', () => {
		const list = listProcedures(STANDARD);
		expect(list.filter((p) => p.autoExec).map((p) => p.autoExec)).toEqual([
			{ kind: 'auto-macro', object: 'Module1', event: 'Auto_Open' },
			{ kind: 'auto-macro', object: 'Module1', event: 'AutoExec' },
		]);
		expect(listProcedures('Sub Main()\nEnd Sub', { moduleName: 'AutoOpen' })[0]?.autoExec).toEqual({
			kind: 'auto-macro',
			object: 'AutoOpen',
			event: 'Main',
		});
		expect(listProcedures('Sub Main()\nEnd Sub')[0]?.autoExec).toBeNull();
	});
	it('hides macros of a private module and of class and form modules', () => {
		expect(listProcedures('Option Private Module\nSub A()\nEnd Sub')[0]?.isMacro).toBe(false);
		expect(listProcedures('Sub A()\nEnd Sub', { moduleKind: 'class' })[0]?.isMacro).toBe(false);
		expect(listProcedures('Sub A()\nEnd Sub', { moduleKind: 'form' })[0]?.isMacro).toBe(false);
	});
	it('lists document module macros except in PowerPoint', () => {
		expect(
			listProcedures('Sub A()\nEnd Sub', { moduleKind: 'document', host: 'excel' })[0]?.isMacro,
		).toBe(true);
		expect(
			listProcedures('Sub A()\nEnd Sub', { moduleKind: 'document', host: 'powerpoint' })[0]
				?.isMacro,
		).toBe(false);
	});
	it('flags document event handlers and WithEvents handlers', () => {
		const source = `Private WithEvents App As Application
Private Sub Workbook_Open()
End Sub
Private Sub Workbook_BeforeClose(Cancel As Boolean)
End Sub
Private Sub Worksheet_Change(ByVal Target As Range)
End Sub
Private Sub Document_New()
End Sub
Private Sub App_WorkbookOpen(ByVal Wb As Workbook)
End Sub
Private Sub Helper_Thing()
End Sub`;
		const document = listProcedures(source, { moduleKind: 'document' });
		expect(document.map((p) => p.autoExec)).toEqual([
			{ kind: 'document-event', object: 'Workbook', event: 'Open' },
			{ kind: 'document-event', object: 'Workbook', event: 'BeforeClose' },
			{ kind: 'document-event', object: 'Worksheet', event: 'Change' },
			{ kind: 'document-event', object: 'Document', event: 'New' },
			{ kind: 'withevents-handler', object: 'App', event: 'WorkbookOpen' },
			null,
		]);
		const asClass = listProcedures(source, { moduleKind: 'class' });
		expect(asClass.map((p) => p.autoExec?.kind ?? null)).toEqual([
			null,
			null,
			null,
			null,
			'withevents-handler',
			null,
		]);
		expect(
			listProcedures(source, { moduleKind: 'standard' }).every((p) => p.autoExec === null),
		).toBe(true);
	});
});
