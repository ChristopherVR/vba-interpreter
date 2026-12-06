import { createInterpreter } from 'vba-interpreter';
import { MemoryFileSystem, browserPlatform } from 'vba-interpreter/browser';

// A folder that lives in memory, seeded with the file the macro reads. In a browser this could be
// a file the user picked; the macro sees it as C:\data\sales.csv and nothing else.
const files = new MemoryFileSystem({
	files: { 'data\\sales.csv': '"North",120\r\n"South",80\r\n"North",45\r\n' },
});

const program = createInterpreter({
	modules: [
		{
			name: 'Report',
			kind: 'standard',
			source: [
				'Sub Summarise()',
				'    Dim region As String, amount As Long, north As Long, south As Long',
				'    Open "data\\sales.csv" For Input As #1',
				'    Do Until EOF(1)',
				'        Input #1, region, amount',
				'        If region = "North" Then north = north + amount Else south = south + amount',
				'    Loop',
				'    Close #1',
				'    Open "data\\summary.txt" For Output As #2',
				'    Print #2, "North"; Tab(10); north',
				'    Print #2, "South"; Tab(10); south',
				'    Close #2',
				'    Dim fso As Object, f As Object',
				'    Set fso = CreateObject("Scripting.FileSystemObject")',
				'    For Each f In fso.GetFolder("data").Files',
				'        Debug.Print f.Name, f.Size',
				'    Next',
				'End Sub',
			].join('\r\n'),
		},
	],
	session: {
		platform: browserPlatform({ files }),
		debug: { print: (line) => console.log(line) },
	},
});

const run = await program.run('Summarise');
console.log(run.status);
// What the macro wrote stays in the file system, for the page to show or download.
console.log((files.readText('data\\summary.txt') ?? '').trimEnd().replaceAll('\r\n', '\n'));
