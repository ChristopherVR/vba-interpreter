import { createInterpreter } from 'vba-interpreter';
import { hostClass, toStr, vStr } from 'vba-interpreter/runtime';

const document = hostClass<string>({
	name: 'Document',
	members: { Title: { get: (title) => vStr(title) } },
})('Quarterly review');

const program = createInterpreter({
	globals: { ThisComponent: document },
	modules: [
		{
			name: 'Report',
			kind: 'standard',
			basic: true,
			source: `Option VBASupport 0
Function Title() As String
    Dim doc As Object
    doc = ThisComponent
    Title = doc.Title
End Function`,
		},
	],
});

const result = await program.run('Report.Title');
if (result.ok && result.value) console.log(toStr(result.value));
program.dispose();
