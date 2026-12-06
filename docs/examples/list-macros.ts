import { listProcedures } from 'vba-interpreter/lang';

// A document module (ThisWorkbook / ThisDocument): Attribute VB_Base marks it.
const documentModule = [
	'Attribute VB_Name = "ThisWorkbook"',
	'Attribute VB_Base = "0{00020819-0000-0000-C000-000000000046}"',
	'Private WithEvents App As Application',
	'Private Sub Workbook_Open()',
	'End Sub',
	'Private Sub App_NewWorkbook(ByVal Wb As Object)',
	'End Sub',
	'Sub Auto_Open()',
	'End Sub',
	'Public Sub Report(Optional ByVal title As String)',
	'End Sub',
].join('\r\n');

for (const host of ['excel', 'word', 'powerpoint'] as const) {
	console.log(`-- ${host}`);
	for (const p of listProcedures(documentModule, { host, moduleKind: 'document' })) {
		const auto = p.autoExec;
		const runs = auto ? ` | ${auto.kind}: ${auto.object}.${auto.event}, runs=${auto.runs}` : '';
		console.log(`${p.name} | macro: ${p.macroName ?? '-'}${runs}`);
	}
}
