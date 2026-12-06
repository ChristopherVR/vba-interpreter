import { createInterpreter } from 'vba-interpreter';
import { makeLocale, type VbaUi } from 'vba-interpreter/runtime';

// MsgBox and InputBox go to the host's UI; either may answer with a Promise (a real dialog).
const ui: VbaUi = {
	msgBox: (prompt, buttons, title) => {
		console.log(`MsgBox [${title}] ${prompt} (buttons ${buttons})`);
		return 6; // vbYes
	},
	inputBox: async (prompt, _title, defaultText) => {
		console.log(`InputBox ${prompt} default "${defaultText}"`);
		return '1234,5'; // read with the session's decimal symbol
	},
};

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    If MsgBox("Continue?", vbYesNo + vbQuestion, "Report") = vbYes Then',
				'        Dim amount As Double',
				'        amount = CDbl(InputBox("Amount", , "0"))',
				'        Debug.Print Format(amount, "#,##0.00"); " "; CStr(amount)',
				'    End If',
				'    Debug.Print Format(Now, "yyyy-mm-dd hh:nn"); " "; Environ("USERNAME"); "|"; Environ("HOME"); "|"',
				'    Debug.Assert 1 = 2',
				'End Sub',
			].join('\r\n'),
		},
	],
	session: {
		ui,
		debug: {
			print: (line) => output.push(line),
			assertFailed: () => output.push('(assertion failed)'),
		},
		// German regional settings: comma decimal, dot grouping.
		locale: makeLocale({ tag: 'de-DE', decimal: ',', thousands: '.', list: ';' }),
		// A fixed clock makes Now, Date, Time and Timer reproducible.
		clock: () => new Date(2026, 11, 6, 9, 30, 0),
		// Only the variables the host chooses to expose; anything else reads as "".
		environ: (name) => (name === 'USERNAME' ? 'ada' : undefined),
		projectName: 'Reports',
	},
});

const result = await program.run('Main');
console.log(result.ok, output);
