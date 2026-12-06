import { createInterpreter } from 'vba-interpreter';
import { MemoryFileSystem, browserPlatform } from 'vba-interpreter/browser';

// The macro's files: an in-memory folder it sees as C:\ (use nodePlatform({ root }) in Node).
const files = new MemoryFileSystem({ files: { 'in.txt': 'hello\r\n' } });
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Dim s As String',
				'    Open "in.txt" For Input As #1: Line Input #1, s: Close #1',
				'    Open "out.txt" For Output As #1: Print #1, UCase(s): Close #1',
				'End Sub',
			].join('\r\n'),
		},
	],
	session: { platform: browserPlatform({ files }) },
});

console.log((await program.run('Main')).status, JSON.stringify(files.readText('out.txt')));
