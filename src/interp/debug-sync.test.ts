import { describe, expect, it } from 'vitest';
import {
	createInterpreter,
	type DebugPause,
	type DebugCommand,
	type InterpreterOptions,
} from '../index';
import { vLng } from '../runtime/index';
const creation: InterpreterOptions['modules'] = [
	{
		name: 'Code',
		kind: 'standard',
		source:
			'Function Main() As Long\n Dim items(1) As New Tracker\n Main=items(1).Count\nEnd Function',
	},
	{
		name: 'Tracker',
		kind: 'class',
		source: 'Public Count As Long\nPrivate Sub Class_Initialize()\n Count=4\nEnd Sub',
	},
];

describe('synchronous-only object initialisation', () => {
	it('allows a synchronous observer to step normally', async () => {
		const seen: DebugPause[] = [];
		const p = createInterpreter({
			modules: creation,
			debugger: {
				breakpoints: [{ module: 'Tracker', line: 3 }],
				onPause: (data) => {
					seen.push(data);
					return 'continue';
				},
			},
		});
		expect(await p.run('Main')).toMatchObject({ value: vLng(4) });
		expect(seen[0]).toMatchObject({ synchronous: true, reason: 'breakpoint' });
		expect(seen[0]?.stack.map((f) => f.procedure)).toEqual(['Class_Initialize', 'Main']);
	});

	it('defers an async pause until the caller has finished the statement', async () => {
		const seen: DebugPause[] = [];
		const p = createInterpreter({
			modules: creation,
			debugger: {
				breakpoints: [{ module: 'Tracker', line: 3 }],
				deferSynchronous: true,
				onPause: async (data) => {
					seen.push(data);
					return 'continue' as const;
				},
			},
		});
		expect(await p.run('Main')).toMatchObject({ value: vLng(4) });
		expect(seen).toHaveLength(1);
		expect(seen[0]?.deferredFrom).toMatchObject({ procedure: 'Class_Initialize', line: 3 });
		expect(seen[0]?.stack[0]).toMatchObject({
			procedure: 'Main',
			line: 3,
			locals: [{ name: 'Main', vt: 3, value: 4 }],
		});
	});

	it('fails closed on an async command at a synchronous-only pause without deferral', async () => {
		const p = createInterpreter({
			modules: creation,
			debugger: {
				breakpoints: [{ module: 'Tracker', line: 3 }],
				onPause: () => new Promise<DebugCommand>(() => {}),
			},
		});
		expect(await p.run('Main')).toMatchObject({ status: 'runtime', error: { number: 51 } });
	});
});
