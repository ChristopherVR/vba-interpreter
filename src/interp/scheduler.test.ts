// Every way into a program goes through one queue with the run contract: host calls into class
// instances and WithEvents handlers outside a run, events while a run waits on its host, End,
// Reset and dispose disconnecting events, compile errors per module, error stacks.
import { describe, expect, it } from 'vitest';
import type { VbaSourceModule } from '../exec/index';
import {
	EMPTY,
	hostClass,
	toStr,
	vLng,
	type EventSink,
	type Value,
	type VbaObject,
} from '../runtime/index';
import { createInterpreter } from './program';

/** The host object of the document module that holds the WithEvents variables. */
const SHEET = hostClass<null>({ name: 'Worksheet', members: {} })(null);

const mod = (name: string, kind: VbaSourceModule['kind'], source: string): VbaSourceModule => ({
	name,
	kind,
	source: source.replace(/\r?\n/g, '\r\n'),
});

/** A host event source: `fire` runs every connected sink, as a host raising an event would. */
function eventSource() {
	const sinks = new Set<EventSink>();
	const source = hostClass<null>({
		name: 'Button',
		members: {},
		connect: (_s, sink) => {
			sinks.add(sink);
			return () => sinks.delete(sink);
		},
	})(null);
	const fire = (event: string) => Promise.all([...sinks].map((s) => s.fire(source, event, [])));
	return { source, sinks, fire };
}

function printer() {
	const lines: string[] = [];
	return { lines, debug: { print: (l: string) => lines.push(l) } };
}

describe('run scheduler', () => {
	it('runs a WithEvents handler fired after the run as a run of its own, with the limits', async () => {
		const { source, fire } = eventSource();
		const out = printer();
		const p = createInterpreter({
			modules: [
				mod(
					'Sheet1',
					'document',
					'Private WithEvents btn As Button\nSub Hook()\n  Set btn = TheButton\nEnd Sub\nPrivate Sub btn_Click()\n  Debug.Print "click"\n  Do\n  Loop\nEnd Sub\n',
				),
			],
			documentObjects: { Sheet1: SHEET },
			globals: { TheButton: source },
			session: { debug: out.debug },
			limits: { maxSteps: 5_000 },
		});
		expect((await p.run('Hook')).ok).toBe(true);
		await expect(Promise.resolve().then(() => fire('Click'))).rejects.toMatchObject({
			name: 'VbaCallbackFailure',
			result: { status: 'limit' },
		});
		expect(out.lines).toEqual(['click']);
		expect(p.isRunning).toBe(false);
	});

	it('queues an event raised while a run waits on its host', async () => {
		const { source, fire } = eventSource();
		const out = printer();
		let release: () => void = () => undefined;
		const host = hostClass<null>({
			name: 'Host',
			members: {
				Wait: { call: () => new Promise<Value>((r) => (release = () => r(EMPTY))) },
			},
		})(null);
		const p = createInterpreter({
			modules: [
				mod(
					'Sheet1',
					'document',
					'Private WithEvents btn As Button\nSub Hook()\n  Set btn = TheButton\nEnd Sub\nSub Main()\n  Debug.Print "before"\n  Host.Wait\n  Debug.Print "after"\nEnd Sub\nPrivate Sub btn_Click()\n  Debug.Print "click"\nEnd Sub\n',
				),
			],
			documentObjects: { Sheet1: SHEET },
			globals: { TheButton: source, Host: host },
			session: { debug: out.debug },
		});
		await p.run('Hook');
		const main = p.run('Main');
		await new Promise((r) => setTimeout(r, 5));
		expect(p.isRunning).toBe(true);
		const clicked = fire('Click');
		await new Promise((r) => setTimeout(r, 5));
		release();
		await main;
		await clicked;
		expect(out.lines).toEqual(['before', 'after', 'click']);
	});

	it('runs an event the host raises synchronously inside the run', async () => {
		const { source, fire } = eventSource();
		const out = printer();
		const host = hostClass<null>({
			name: 'Host',
			members: {
				Poke: {
					call: () => {
						void fire('Click');
						return EMPTY;
					},
				},
			},
		})(null);
		const p = createInterpreter({
			modules: [
				mod(
					'Sheet1',
					'document',
					'Private WithEvents btn As Button\nSub Main()\n  Set btn = TheButton\n  Debug.Print "before"\n  Host.Poke\n  Debug.Print "after"\nEnd Sub\nPrivate Sub btn_Click()\n  Debug.Print "click"\nEnd Sub\n',
				),
			],
			documentObjects: { Sheet1: SHEET },
			globals: { TheButton: source, Host: host },
			session: { debug: out.debug },
		});
		expect((await p.run('Main')).ok).toBe(true);
		expect(out.lines).toEqual(['before', 'click', 'after']);
	});

	it('disconnects WithEvents on End, reset and dispose', async () => {
		const { source, sinks } = eventSource();
		const p = createInterpreter({
			modules: [
				mod(
					'Sheet1',
					'document',
					'Private WithEvents btn As Button\nSub Hook()\n  Set btn = TheButton\nEnd Sub\nSub Quit()\n  End\nEnd Sub\nPrivate Sub btn_Click()\nEnd Sub\n',
				),
			],
			documentObjects: { Sheet1: SHEET },
			globals: { TheButton: source },
		});
		await p.run('Hook');
		expect(sinks.size).toBe(1);
		expect(await p.run('Quit')).toMatchObject({ status: 'end' });
		expect(sinks.size).toBe(0);
		await p.run('Hook');
		await p.reset();
		expect(sinks.size).toBe(0);
		await p.run('Hook');
		p.dispose();
		expect(sinks.size).toBe(0);
		expect(await p.run('Hook')).toMatchObject({ ok: false, error: { number: 51 } });
	});

	it('never terminates an object the host received, and terminates what a callback dropped', async () => {
		const out = printer();
		const p = createInterpreter({
			modules: [
				mod(
					'C1',
					'class',
					'Private Sub Class_Terminate()\n  Debug.Print "bye"\nEnd Sub\nPublic Function Child() As C1\n  Set Child = New C1\nEnd Function\nPublic Sub Temp()\n  Dim t As C1\n  Set t = New C1\nEnd Sub\n',
				),
				mod('Module1', 'standard', 'Function Make() As C1\n  Set Make = New C1\nEnd Function\n'),
			],
			session: { debug: out.debug },
		});
		const made = await p.run('Make');
		const o = (made.value as { vt: 9; v: VbaObject }).v;
		// The host may keep what a callback returns; it cannot say when it lets go.
		await o.call('Child', []);
		expect(out.lines).toEqual([]);
		// A local of the callback terminates when the callback ends, as in a run.
		await o.call('Temp', []);
		expect(out.lines).toEqual(['bye']);
	});

	it('reports the procedure, line, column and call stack of an unhandled error', async () => {
		const p = createInterpreter({
			modules: [
				mod(
					'Module1',
					'standard',
					'Sub Main()\n  Inner\nEnd Sub\nSub Inner()\n    Err.Raise 5\nEnd Sub\n',
				),
			],
		});
		const r = await p.run('Main');
		expect(r.status).toBe('runtime');
		expect(r.error).toMatchObject({
			number: 5,
			module: 'Module1',
			procedure: 'Inner',
			line: 5,
			column: 5,
			stack: [
				{ module: 'Module1', procedure: 'Inner', line: 5, column: 5 },
				{ module: 'Module1', procedure: 'Main', line: 2, column: 3 },
			],
		});
	});

	it('blocks only the procedures that reach a module with a compile error', async () => {
		const p = createInterpreter({
			modules: [
				mod('Good', 'standard', 'Function Ok() As Long\n  Ok = 1\nEnd Function\n'),
				mod('Bad', 'standard', 'Sub Broken()\n  x = \nEnd Sub\nSub Fine()\nEnd Sub\n'),
				mod('Uses', 'standard', 'Sub CallsBad()\n  Fine\nEnd Sub\n'),
			],
		});
		const canRun = Object.fromEntries(p.procedures().map((x) => [x.name, x.canRun]));
		expect(canRun).toEqual({ Ok: true, Broken: false, Fine: false, CallsBad: false });
		expect(await p.run('Ok')).toMatchObject({ status: 'completed', value: vLng(1) });
		const r = await p.run('CallsBad');
		expect(r.status).toBe('compile');
		expect(r.error?.module).toBe('Bad');
		expect(r.error?.description).toMatch(/^Compile error: /);
	});

	it('nests a run made synchronously from a host member, as Application.Run', async () => {
		const out = printer();
		let program: ReturnType<typeof createInterpreter> | null = null;
		const host = hostClass<null>({
			name: 'App',
			members: {
				Run: {
					get: (_s, args) => {
						const name = toStr(args[0] ?? EMPTY);
						return (program as NonNullable<typeof program>).run(name).then((r) => r.value ?? EMPTY);
					},
				},
			},
		})(null);
		program = createInterpreter({
			modules: [
				mod(
					'Module1',
					'standard',
					'Sub Main()\n  Debug.Print App.Run("Inner")\nEnd Sub\nFunction Inner() As Long\n  Inner = 42\nEnd Function\n',
				),
			],
			globals: { App: host },
			session: { debug: out.debug },
		});
		expect(await program.run('Main')).toMatchObject({ ok: true });
		expect(out.lines).toEqual([' 42 ']);
	});
});
