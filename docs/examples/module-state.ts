import { createInterpreter } from 'vba-interpreter';
import { toStr } from 'vba-interpreter/runtime';

const program = createInterpreter({
	modules: [
		{
			name: 'Counter',
			kind: 'standard',
			source: [
				'Private count As Long',
				'Public Function Bump() As Long',
				'    count = count + 1',
				'    Bump = count',
				'End Function',
				'Public Sub Finish()',
				'    End',
				'End Sub',
				'Public Sub Pause()',
				'    Stop',
				'    count = 100',
				'End Sub',
			].join('\r\n'),
		},
	],
});

const bump = async () => {
	const r = await program.run('Bump');
	return r.value ? toStr(r.value) : r.error?.description;
};

// Module variables keep their values between runs, as in VBA.
console.log(await bump(), await bump(), await bump());

// `Stop` halts the run (there is no debugger to break into); state is kept.
const paused = await program.run('Pause');
console.log(paused.ok, paused.aborted, await bump());

// `End` stops the program and resets every module variable.
const ended = await program.run('Finish');
console.log(ended.ok, ended.aborted, await bump());

// After dispose, every call fails with error 51.
program.dispose();
console.log((await program.run('Bump')).error);
