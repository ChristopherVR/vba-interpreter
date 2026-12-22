import { createInterpreter, type DebugCommand } from 'vba-interpreter';

const program = createInterpreter({
	modules: [
		{
			name: 'Example',
			kind: 'standard',
			source: [
				'Sub Main()',
				'  Dim n As Long',
				'  n = 4',
				'  n = n + 1',
				'  Debug.Print n',
				'End Sub',
			].join('\r\n'),
		},
	],
	debugger: {
		breakpoints: [{ module: 'Example', line: 4 }],
		deferSynchronous: true,
		async onPause({ reason, stack }, inspector): Promise<DebugCommand> {
			const frame = stack[0];
			console.log(reason, frame?.line, frame?.locals[0]?.value);
			if (inspector && reason === 'breakpoint') {
				const watch = await inspector.evaluate('n * 10');
				console.log(watch.ok ? watch.result.value : watch.message);
				await inspector.assign('n = 40');
			}
			// An editor can wait for its user's command here.
			return reason === 'breakpoint' ? 'stepOver' : 'continue';
		},
	},
});
console.log((await program.run('Main')).status);
