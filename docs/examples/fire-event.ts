import { createInterpreter } from 'vba-interpreter';
import { hostClass, tempRef, vBool, vStr } from 'vba-interpreter/runtime';

// The host object that the document module `ThisWorkbook` extends. Its `typeName()` is the
// prefix of the handlers: `Workbook_Open`, `Workbook_BeforeClose`.
const workbook = hostClass<{ name: string }>({
	name: 'Workbook',
	members: { Name: { get: (s) => vStr(s.name) } },
})({ name: 'Budget.xlsm' });

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'ThisWorkbook',
			kind: 'document',
			source: [
				'Private Sub Workbook_Open()',
				'    Debug.Print "Opened " & Me.Name',
				'End Sub',
				'Private Sub Workbook_BeforeClose(Cancel As Boolean)',
				'    Debug.Print "Closing " & Name',
				'    Cancel = True',
				'End Sub',
			].join('\r\n'),
		},
	],
	documentObjects: { ThisWorkbook: workbook },
	session: { debug: { print: (line) => output.push(line) } },
});

await program.fireEvent('ThisWorkbook', 'Open', []);

// Arguments are references, so the handler can answer through them.
const cancel = tempRef(vBool(false));
await program.fireEvent('ThisWorkbook', 'BeforeClose', [cancel]);
console.log(output, 'cancelled:', cancel.get());

// An event without a handler is not an error.
console.log(await program.fireEvent('ThisWorkbook', 'Activate', []));
program.dispose();
