/// <reference lib="dom" />
// Files that survive a reload: a folder of the origin private file system, which the macro sees
// as C:\. Pass a folder of your own, not the OPFS root, so the macro sees nothing else.
import { createInterpreter } from 'vba-interpreter';
import { OpfsFileSystem, browserPlatform } from 'vba-interpreter/browser';

export async function runWithSavedFiles(source: string): Promise<string> {
	const root = await navigator.storage.getDirectory();
	const folder = await root.getDirectoryHandle('macros', { create: true });
	const program = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source }],
		session: { platform: browserPlatform({ files: new OpfsFileSystem(folder) }) },
	});
	const run = await program.run('Main');
	return run.status;
}
