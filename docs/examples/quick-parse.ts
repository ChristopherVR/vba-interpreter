import { listProcedures, parseModule } from 'vba-interpreter/lang';

const source = [
	'Attribute VB_Name = "Module1"',
	'Sub Auto_Open()',
	'    MsgBox "Hello"',
	'End Sub',
	'',
	'Private Sub Helper()',
	'End Sub',
	'',
	'Function Twice(ByVal x As Long) As Long',
	'    Twice = x * 2',
	'End Function',
].join('\r\n');

const { module, diagnostics } = parseModule(source);
console.log(`diagnostics: ${diagnostics.length}`);

for (const p of listProcedures(module, { host: 'excel' })) {
	const flags = [
		p.isMacro ? 'macro' : '',
		p.autoExec ? `runs without a click: ${p.autoExec.kind}` : '',
	]
		.filter(Boolean)
		.join(', ');
	console.log(`${p.scope} ${p.kind} ${p.name}${flags ? ` (${flags})` : ''}`);
}
