import { expect, it } from 'vitest';
import { EMPTY, hostClass, vLng } from '../runtime/index';
import { createInterpreter, type HostEvent } from './index';

function workbook(handler: string, count = 1, maxSteps = 5000) {
	const printed: string[] = [];
	const events: HostEvent[] = [];
	let edits = 0;
	const sheet = hostClass<null>({
		name: 'Worksheet',
		members: {
			Edit: {
				call: async () => {
					for (let i = 0; i < count; i++)
						events.push({ module: 'sheet1', event: 'Change', args: [vLng(++edits)] });
					return EMPTY;
				},
			},
		},
	})(null);
	const program = createInterpreter({
		modules: [
			{
				name: 'Module1',
				kind: 'standard',
				source: 'Sub Main()\r\nOn Error Resume Next\r\nHost.Edit\r\nDebug.Print "after"\r\nEnd Sub',
			},
			{
				name: 'Sheet1',
				kind: 'document',
				source: 'Private Sub Worksheet_Change(ByVal n As Long)\r\n' + handler + '\r\nEnd Sub',
			},
		],
		globals: { Host: sheet },
		documentObjects: { Sheet1: sheet },
		session: { debug: { print: (line) => printed.push(line.trim()) } },
		takeHostEvents: () => events.splice(0),
		limits: { maxCallDepth: 8, maxSteps },
	});
	return { program, printed };
}

it('delivers queued document events in the same run before the caller continues', async () => {
	const { program, printed } = workbook(
		'Debug.Print n\r\nIf n = 1 Then Host.Edit\r\nDebug.Print "done"',
	);
	expect(await program.run('Main')).toMatchObject({ ok: true });
	expect(printed).toEqual(['1', '2', 'done', 'done', 'after']);
});

it('keeps a host event handler failure outside the caller error handler', async () => {
	const { program, printed } = workbook('Err.Raise 5');
	expect(await program.run('Main')).toMatchObject({ ok: false, error: { number: 5 } });
	expect(printed).toEqual([]);
});

it('bounds recursive notifications by the current call depth', async () => {
	const { program } = workbook('Host.Edit');
	expect(await program.run('Main')).toMatchObject({ ok: false, error: { number: 28 } });
});

it('charges recursive handlers to the same statement budget', async () => {
	const { program } = workbook('Host.Edit', 1, 4);
	expect(await program.run('Main')).toMatchObject({ ok: false, status: 'limit' });
});

it('rejects oversized batches before dispatch', async () => {
	const { program, printed } = workbook('Debug.Print n', 65);
	expect(await program.run('Main')).toMatchObject({ ok: true });
	expect(printed).toEqual(['after']);
});
