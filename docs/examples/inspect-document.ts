import { listProcedures, tokenizeForHighlight, type ModuleKind } from 'vba-interpreter/lang';

// The VBA modules of a workbook that arrived by email, read before anything runs.
const modules: { name: string; kind: ModuleKind; source: string }[] = [
	{
		name: 'ThisWorkbook',
		kind: 'document',
		source: [
			'Private Sub Workbook_Open()',
			'    Shell "cmd /c start https://example.invalid"',
			'End Sub',
		].join('\r\n'),
	},
	{
		name: 'Module1',
		kind: 'standard',
		source: [
			'Sub Auto_Open()',
			'    Kill Environ("TEMP") & "\*.*"',
			'End Sub',
			'Sub Totals()',
			'    Range("B10") = Application.Sum(Range("B1:B9"))',
			'End Sub',
		].join('\r\n'),
	},
];

/** Names that reach outside a document: the library refuses them, but a user should know. */
const RISKY = new Set(['shell', 'kill', 'createobject', 'getobject', 'sendkeys', 'declare']);

for (const m of modules) {
	for (const p of listProcedures(m.source, { host: 'excel', moduleKind: m.kind })) {
		if (p.autoExec?.runs) {
			console.log(`${m.name}.${p.name} runs by itself (${p.autoExec.kind})`);
		}
	}
	const used = new Set(
		tokenizeForHighlight(m.source)
			.map((t) => m.source.slice(t.span.start.offset, t.span.end.offset).toLowerCase())
			.filter((word) => RISKY.has(word)),
	);
	if (used.size > 0) console.log(`${m.name} uses: ${[...used].join(', ')}`);
}
