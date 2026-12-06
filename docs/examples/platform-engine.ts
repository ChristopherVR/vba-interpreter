import { createInterpreter } from 'vba-interpreter';
import { MemoryFileSystem, browserPlatform } from 'vba-interpreter/browser';
import type { CompileVba, VbaProgramOptions } from 'vba-interpreter/exec';

// The platform is part of the session options of the executor contract, so the host chooses the
// engine separately: the interpreter here, or any other CompileVba (a compiler to JavaScript, for
// one). File statements and built-in objects live in the runtime, so both behave the same.
function run(compile: CompileVba, options: VbaProgramOptions) {
	return compile(options).run('Main');
}

const files = new MemoryFileSystem();
const result = await run(createInterpreter, {
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source:
				'Sub Main()\r\n    Open "log.txt" For Append As #1\r\n    Write #1, "started", 1\r\n    Close #1\r\nEnd Sub\r\n',
		},
	],
	session: { platform: browserPlatform({ files }) },
});

console.log(result.status, JSON.stringify(files.readText('log.txt')));
