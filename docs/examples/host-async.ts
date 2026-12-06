import { createInterpreter } from 'vba-interpreter';
import { EMPTY, hostClass, toStr, vStr, type VbaObject } from 'vba-interpreter/runtime';

// A member may answer with a Promise: a host behind a Worker boundary, a dialog, a lookup. Mark
// such an object `async: true`, so the runtime's synchronous paths (an operator reading a default
// member) refuse it cleanly instead of receiving a Promise.
const lookup = hostClass<Map<string, string>>({
	name: 'Directory',
	members: {
		Find: {
			params: ['Name'],
			get: async (people, [name = EMPTY]) => {
				await new Promise((resolve) => setTimeout(resolve, 1));
				return vStr(people.get(toStr(name).toLowerCase()) ?? 'unknown');
			},
		},
	},
});
const directory: VbaObject = {
	...lookup(
		new Map([
			['ada', 'Analyst'],
			['grace', 'Admiral'],
		]),
	),
	async: true,
};

const output: string[] = [];
const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Main()',
				'    Dim who As Variant',
				'    For Each who In Array("Ada", "Grace", "Linus")',
				'        Debug.Print who & ": " & Directory.Find(who)',
				'    Next',
				'End Sub',
			].join('\r\n'),
		},
	],
	globals: { Directory: directory },
	session: { debug: { print: (line) => output.push(line) } },
});

// The interpreter awaits the member and carries on; code that never touches an asynchronous
// member never allocates a Promise.
const result = await program.run('Main');
console.log(result.ok, output);
