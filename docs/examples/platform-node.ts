import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterpreter } from 'vba-interpreter';
import { nodePlatform } from 'vba-interpreter/node';

// The macro's whole world: one folder, which it sees as C:\. Writing is off unless granted, and
// Environ reads only the variables listed.
const root = mkdtempSync(join(tmpdir(), 'vba-macro-'));
writeFileSync(join(root, 'names.txt'), 'Ann\r\nBob\r\n');

const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Dim name As String, n As Long',
				'    Open "names.txt" For Input As #1',
				'    Open "greetings.txt" For Output As #2',
				'    Do Until EOF(1)',
				'        Line Input #1, name',
				'        Print #2, "Hello, " & name',
				'        n = n + 1',
				'    Loop',
				'    Close',
				'    Debug.Print n; "greetings in "; CurDir',
				'    Debug.Print "PATH is [" & Environ("PATH") & "]"',
				'    On Error Resume Next',
				'    Open "..\\..\\outside.txt" For Output As #3',
				'    Debug.Print "Leaving the folder:"; Err.Number; Err.Description',
				'End Sub',
			].join('\r\n'),
		},
	],
	session: {
		platform: nodePlatform({ root, write: true, env: ['APP_MODE'] }),
		debug: { print: (line) => console.log(line) },
	},
});

const run = await program.run('Main');
console.log(run.status);
console.log(readFileSync(join(root, 'greetings.txt'), 'latin1').trimEnd().replaceAll('\r\n', '\n'));
rmSync(root, { recursive: true, force: true });
