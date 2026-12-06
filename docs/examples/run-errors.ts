import { createInterpreter, type VbaSourceModule } from 'vba-interpreter';

const module1: VbaSourceModule = {
	name: 'Module1',
	kind: 'standard',
	source: [
		'Sub Divide()',
		'    Dim a As Long',
		'    a = 1 / 0',
		'End Sub',
		'Function Safe() As String',
		'    On Error GoTo Failed',
		'    Err.Raise 1000, "Safe", "Custom failure"',
		'    Exit Function',
		'Failed:',
		'    Safe = Err.Number & " " & Err.Source & ": " & Err.Description',
		'End Function',
	].join('\r\n'),
};
const program = createInterpreter({ modules: [module1] });

// An unhandled run-time error ends the run with its number, text and location.
const divide = await program.run('Divide');
console.log(divide.status, divide.error);

// Errors handled with On Error never leave the program.
const safe = await program.run('Safe');
console.log(safe.ok, safe.value);

// Unknown procedure names fail without running anything.
console.log((await program.run('Missing')).error);

// Compile errors are reported up front, in the VBA editor's wording. A procedure whose module
// (or a module it calls) has one cannot run, as in VBA; the rest of the project still runs.
const broken = createInterpreter({
	modules: [
		module1,
		{ name: 'Broken', kind: 'standard', source: 'Sub Oops()\r\n    If True Then\r\nEnd Sub\r\n' },
	],
});
for (const d of broken.diagnostics) console.log(d.severity, d.module, d.span.start.line, d.message);
for (const p of broken.procedures()) console.log(`${p.module}.${p.name} canRun=${p.canRun}`);
const oops = await broken.run('Oops');
console.log(oops.status, oops.error?.description);
console.log((await broken.run('Safe')).status);
