import {
	createInterpreter,
	type CompileVba,
	type VbaProgram,
	type VbaRunResult,
} from 'vba-interpreter';

// Any executor is a `CompileVba`: source modules and options in, a `VbaProgram` out. Hosts code
// against the contract only, so they can swap executors, or wrap one, as this audit log does.
const withAudit =
	(inner: CompileVba, log: (entry: string) => void): CompileVba =>
	(options) => {
		const program = inner(options);
		const audited = async (what: string, run: () => Promise<VbaRunResult>) => {
			const result = await run();
			log(`${what}: ${result.ok ? 'ok' : `failed (${result.error?.number})`}`);
			return result;
		};
		const wrapped: VbaProgram = {
			diagnostics: program.diagnostics,
			get isRunning() {
				return program.isRunning;
			},
			procedures: () => program.procedures(),
			run: (name, args) => audited(`run ${name}`, () => program.run(name, args)),
			fireEvent: (object, event, args) =>
				audited(`event ${object}.${event}`, () => program.fireEvent(object, event, args)),
			reset: () => program.reset(),
			dispose: () => program.dispose(),
		};
		return wrapped;
	};

const compile: CompileVba = withAudit(createInterpreter, (entry) => console.log(entry));
const program = compile({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: 'Sub A()\r\nEnd Sub\r\nSub B()\r\n    Error 13\r\nEnd Sub\r\n',
		},
	],
});
await program.run('A');
await program.run('B');
program.dispose();
