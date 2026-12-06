import { createInterpreter } from 'vba-interpreter';
import { toStr, vDbl, vStr } from 'vba-interpreter/runtime';

const program = createInterpreter({
	modules: [
		{
			name: 'Pricing',
			kind: 'standard',
			source: [
				'Public Function Gross(ByVal net As Double, Optional ByVal rate As Double = 0.2) As Currency',
				'    Gross = net * (1 + rate)',
				'End Function',
				'Public Function Label(ByVal name As String) As String',
				'    Label = UCase$(Left$(name, 1)) & Mid$(name, 2)',
				'End Function',
			].join('\r\n'),
		},
	],
});

// Arguments are runtime values, passed ByVal; a Function's result comes back in `value`.
const gross = await program.run('Pricing.Gross', [vDbl(100)]);
console.log(gross.ok, gross.value, gross.value && toStr(gross.value));

const label = await program.run('Label', [vStr('widget')]);
console.log(label.value && toStr(label.value));

// Every procedure of every module, with what the Macros dialog needs.
console.log(
	program.procedures().map((p) => `${p.module}.${p.name} (${p.kind}, macro: ${p.isMacro})`),
);
program.dispose();
