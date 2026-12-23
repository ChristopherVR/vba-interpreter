import { describe, expect, it } from 'vitest';
import { officeTable } from '../__fixtures__/helpers';
import type { ModuleKind } from '../ast/module';
import type { MacroHost } from './host-rules';
import { listProcedures } from './procedures';

interface ModuleCase {
	readonly kind?: ModuleKind;
	readonly source?: string;
	readonly append?: string;
}
interface MacroTable {
	readonly common: Readonly<Record<string, ModuleCase>>;
	readonly hosts: Readonly<
		Record<string, { modules: Readonly<Record<string, ModuleCase>>; listed: string[] }>
	>;
}
const macroTable = officeTable<MacroTable>('office-macros');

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
	// Observed in Visio 16.0's Macros dialog (`office-macros.json`): standard modules and
	// ThisDocument are listed and qualified with their module name, while class modules are omitted.
	it('lists and qualifies macros for Visio as observed in Visio 16.0', () => {
		const listed = (moduleKind: ModuleKind) =>
			listProcedures(STANDARD, { host: 'visio', moduleKind })
				.filter((p) => p.isMacro)
				.map((p) => p.macroName);
		const shown = [
			'Module1.Visible',
			'Module1.AlsoVisible',
			'Module1.Auto_Open',
			'Module1.AutoExec',
		];
		expect(listed('standard')).toEqual(shown);
		expect(listed('document')).toEqual(shown);
		expect(listed('class')).toEqual([]);
	});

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
			{ kind: 'auto-macro', object: 'Module1', event: 'Auto_Open', runs: true },
			{ kind: 'auto-macro', object: 'Module1', event: 'AutoExec', runs: true },
		]);
		expect(listProcedures('Sub Main()\nEnd Sub', { moduleName: 'AutoOpen' })[0]?.autoExec).toEqual({
			kind: 'auto-macro',
			object: 'AutoOpen',
			event: 'Main',
			runs: true,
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
			{ kind: 'document-event', object: 'Workbook', event: 'Open', runs: true },
			{ kind: 'document-event', object: 'Workbook', event: 'BeforeClose', runs: true },
			{ kind: 'document-event', object: 'Worksheet', event: 'Change', runs: true },
			{ kind: 'document-event', object: 'Document', event: 'New', runs: true },
			{ kind: 'withevents-handler', object: 'App', event: 'WorkbookOpen', runs: true },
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
	it('lists what the Macros dialog of each host lists (office-macros.json)', () => {
		for (const [host, { modules, listed }] of Object.entries(macroTable.hosts)) {
			const names: string[] = [];
			for (const name of new Set([...Object.keys(macroTable.common), ...Object.keys(modules)])) {
				const common = macroTable.common[name];
				const own = modules[name];
				const source = (own?.source ?? common?.source ?? '') + (own?.append ?? '');
				const moduleKind = own?.kind ?? common?.kind ?? 'standard';
				for (const info of listProcedures(source, {
					host: host as MacroHost,
					moduleKind,
					moduleName: name,
				}))
					if (info.macroName) names.push(info.macroName);
			}
			names.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
			expect(names, host).toEqual(listed);
		}
	});
	it('lists a Sub whose parameters are all Optional, but not one with a ParamArray', () => {
		const list = listProcedures(
			`Sub A(Optional x, Optional ByVal y As Long = 1)
End Sub
Sub B(Optional x, ParamArray r())
End Sub`,
		);
		expect(list.map((p) => p.isMacro)).toEqual([true, false]);
	});
	it('marks Auto_ macros in an Excel document module as not run', () => {
		const source = `Sub Auto_Open()
End Sub
Sub AutoOpen()
End Sub`;
		const excel = listProcedures(source, { moduleKind: 'document', host: 'excel' });
		expect(excel.map((p) => p.autoExec?.runs)).toEqual([false, true]);
		const generic = listProcedures(source, { moduleKind: 'document' });
		expect(generic.map((p) => p.autoExec?.runs)).toEqual([true, true]);
	});
	it('matches WithEvents handlers to the longest declared variable', () => {
		const source = `Private WithEvents my_app As Application
Private WithEvents my As Application
Private Sub my_app_NewWorkbook(ByVal Wb As Workbook)
End Sub
Private Sub my_Other()
End Sub`;
		const list = listProcedures(source, { moduleKind: 'class' });
		expect(list.map((p) => p.autoExec)).toEqual([
			{ kind: 'withevents-handler', object: 'my_app', event: 'NewWorkbook', runs: true },
			{ kind: 'withevents-handler', object: 'my', event: 'Other', runs: true },
		]);
	});
	it('flags ActiveX control events that fire as a document opens, only in document modules', () => {
		const source = `Private Sub Frame1_Layout()
End Sub
Private Sub InkPicture1_Painted(ByVal hDC As Long, ByVal Rect As Object)
End Sub
Private Sub TextBox1_Change()
End Sub
Private Sub CommandButton1_Click()
End Sub`;
		const document = listProcedures(source, { moduleKind: 'document' });
		expect(document.map((p) => p.autoExec && `${p.autoExec.kind} ${p.autoExec.object}`)).toEqual([
			'control-event Frame1',
			'control-event InkPicture1',
			'control-event TextBox1',
			null,
		]);
		const form = listProcedures(source, { moduleKind: 'form' });
		expect(form.every((p) => p.autoExec === null)).toBe(true);
	});
});
