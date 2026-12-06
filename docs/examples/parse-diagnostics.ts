import { parseModule } from 'vba-interpreter/lang';

// Bad code never throws: each problem is a diagnostic in the VBA editor's wording, and the
// parser still returns a tree for everything it could read.
const { module, diagnostics } = parseModule(
	[
		'Sub Broken()',
		'    If x > 1 Then',
		'        x = (1 + ',
		'End Sub',
		'',
		'Sub Fine()',
		'End Sub',
	].join('\r\n'),
);

for (const d of diagnostics) {
	console.log(
		`${d.severity} at ${d.span.start.line}:${d.span.start.column} ${d.code}: ${d.message}`,
	);
}
const names = module.members.flatMap((m) =>
	m.kind === 'ProcedureDeclaration' ? [m.name.name] : [],
);
console.log('procedures:', names);
