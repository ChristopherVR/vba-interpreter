// A host member that calls back into the program after it awaited something (`reentry`, or the
// platform's async context), and `dispose` while a run is in progress.
import { AsyncLocalStorage } from 'node:async_hooks';
import { describe, expect, it } from 'vitest';
import { EMPTY, hostClass, toStr, vLng, type Value, type VbaObject } from '../runtime/index';
import type { VbaReenter, VbaRunResult } from '../exec/contract';
import { createInterpreter } from './program';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const SOURCE = `Public Kept As New C, N
Function Inner(): N = N + 1: Inner = N: Debug.Print "inner" & N: End Function
Function Slow(): Slow = Host.Later(): Debug.Print "slow": End Function
Function Outer(): Outer = Host.Work("Slow") + 1: Debug.Print "outer": End Function
Sub Bad(): Err.Raise 5: End Sub
Sub Forever(): Do: Loop: End Sub
Sub Other(): Debug.Print "other": End Sub
Sub Main()
  STATEMENT
  Debug.Print "end"
End Sub`;
const CLASS = `Public Function Twice(x): Debug.Print "twice": Twice = Host.Later() * x: End Function
Public Sub Quit(): End: End Sub
Public Sub Fail(): Err.Raise 1004, , "failed": End Sub`;

const object = (v: Value) => (v as { v: VbaObject }).v;

type Work = (reenter: VbaReenter, arg: Value) => Promise<Value>;

/** Runs Main; `Host.Work` awaits before `work`, with `reentry` or with the async context. */
function setup(statement: string, how: 'reentry' | 'context', work: Work, maxMillis = 1000) {
	const out: string[] = [];
	const Host = hostClass<null>({
		name: 'Host',
		members: {
			Later: { get: () => wait(2).then(() => vLng(2)) },
			Work: {
				call: async (_s, [arg = EMPTY]) => {
					const reenter: VbaReenter =
						how === 'reentry' ? program.reentry() : async (inside) => inside();
					await wait(2);
					return work(reenter, arg);
				},
			},
		},
	})(null);
	const program = createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source: SOURCE.replace('STATEMENT', statement) },
			{ name: 'C', kind: 'class', source: CLASS },
		],
		globals: { Host },
		session: {
			debug: { print: (line) => void out.push(line.trim()) },
			...(how === 'context'
				? { platform: { name: 'test', asyncContext: () => new AsyncLocalStorage<unknown>() } }
				: {}),
		},
		limits: { maxMillis },
	});
	return { program, out };
}

describe.each(['reentry', 'context'] as const)('a host member that awaited, with %s', (how) => {
	it('runs a procedure inside the run that waits for it', async () => {
		const { program, out } = setup(
			'Debug.Print Host.Work("Inner") + Host.Work("Outer")',
			how,
			async (reenter, name) => {
				const r = await reenter(() => program.run(toStr(name)));
				await wait(2);
				return r.value ?? vLng(-1);
			},
		);
		expect((await program.run('Main')).status).toBe('completed');
		expect(out).toEqual(['inner1', 'slow', 'outer', '4', 'end']);
		expect(program.isRunning).toBe(false);
	});

	it('runs several one inside the other, and calls objects', async () => {
		const { program, out } = setup('Debug.Print Host.Work(Kept)', how, async (reenter, o) => {
			const twice = () => object(o).call('Twice', [vLng(3)]);
			const all = await Promise.all([reenter(twice), reenter(twice)]);
			return vLng(all.reduce((sum, v) => sum + Number(toStr(v)), 0));
		});
		expect((await program.run('Main')).status).toBe('completed');
		expect(out).toEqual(['twice', 'twice', '12', 'end']);
	});

	it('gives an error to the member, which may handle it', async () => {
		const { program, out } = setup('Host.Work Kept', how, async (reenter, o) => {
			const r = await reenter(() => program.run('Bad'));
			expect(r).toMatchObject({ status: 'runtime', error: { number: 5 } });
			await expect(reenter(async () => object(o).call('Fail', []))).rejects.toMatchObject({
				number: 1004,
			});
			return EMPTY;
		});
		expect((await program.run('Main')).status).toBe('completed');
		expect(out).toEqual(['end']);
	});

	it('ends the run on End, also when the member swallows it', async () => {
		const { program, out } = setup('Host.Work Kept', how, async (reenter, o) => {
			await reenter(async () => object(o).call('Quit', [])).catch(() => undefined);
			return EMPTY;
		});
		expect((await program.run('Main')).status).toBe('end');
		expect(out).toEqual([]);
	});

	it('stays within the limits of the run', async () => {
		const { program } = setup(
			'Host.Work',
			how,
			async (reenter) => {
				await reenter(() => program.run('Forever'));
				return EMPTY;
			},
			60,
		);
		expect((await program.run('Main')).status).toBe('limit');
		expect(program.isRunning).toBe(false);
		expect((await program.run('Other')).status).toBe('completed');
	});

	it('still queues a call from outside', async () => {
		const { program, out } = setup('Host.Work', how, async (reenter) => {
			await wait(10);
			await reenter(() => program.run('Inner'));
			return EMPTY;
		});
		const main = program.run('Main');
		await wait(5);
		const other = program.run('Other');
		await Promise.all([main, other]);
		expect(out).toEqual(['inner1', 'end', 'other']);
	});
});

it.each(['reentry', 'context'] as const)(
	'reset in a member of the run answers at once and follows the run, with %s',
	async (how) => {
		const { program, out } = setup(
			'N = 7: Host.Work: Debug.Print "still" & N',
			how,
			async (reenter) => {
				await reenter(() => program.reset());
				return EMPTY;
			},
		);
		expect((await program.run('Main')).status).toBe('completed');
		await program.run('Inner');
		expect(out).toEqual(['still7', 'end', 'inner1']);
	},
);

it('reentry refuses work for a run that is over, and is a plain call outside a run', async () => {
	let late: Promise<unknown> | undefined;
	const { program, out } = setup('Host.Work', 'reentry', async (reenter) => {
		late = wait(20).then(() => reenter(() => program.run('Inner')));
		late.catch(() => undefined);
		return EMPTY;
	});
	await program.run('Main');
	await expect(late).rejects.toMatchObject({
		name: 'VbaCallbackFailure',
		result: { status: 'cancel' },
	});
	expect((await program.reentry()(() => program.run('Other'))).status).toBe('completed');
	expect(out).toEqual(['end', 'other']);
});

it('a member that did not wait for its run in an async context has it queued', async () => {
	let late: Promise<VbaRunResult> | undefined;
	const { program, out } = setup('Host.Work', 'context', async () => {
		late = wait(10).then(() => program.run('Other'));
		return EMPTY;
	});
	await program.run('Main');
	expect((await late)?.status).toBe('completed');
	expect(out).toEqual(['end', 'other']);
});

describe('dispose during a run', () => {
	/** A program whose Host.Bye disposes it, at once or after an await. */
	function disposing(body: string, async: boolean) {
		const out: string[] = [];
		const Host = hostClass<null>({
			name: 'Host',
			members: {
				Bye: {
					call: () => {
						if (async)
							return wait(2)
								.then(() => (program.dispose(), wait(2)))
								.then(() => EMPTY);
						program.dispose();
						return EMPTY;
					},
				},
				Never: { call: () => new Promise<Value>(() => undefined) },
			},
		})(null);
		const program = createInterpreter({
			modules: [
				{
					name: 'M',
					kind: 'standard',
					source: `Public N, K As New C
Sub Main()
  On Error Resume Next
  N = 7: K.X = 1
  ${body}
End Sub
Sub Loops(): Do: Loop: End Sub
Sub Show(): Debug.Print "shown" & N: End Sub`,
				},
				{
					name: 'C',
					kind: 'class',
					source: 'Public X\nPrivate Sub Class_Terminate(): Debug.Print "bye": End Sub',
				},
			],
			globals: { Host },
			session: { debug: { print: (line) => void out.push(line) } },
			limits: { maxMillis: 2000 },
			yieldMillis: 5,
		});
		return { program, out };
	}
	const DISPOSED = { status: 'cancel', message: 'The program was disposed' };

	it.each([
		['Host.Bye: Show', false],
		['Host.Bye: Show', true],
		['Host.Bye', false],
		['Host.Bye', true],
	])('ends %s (async: %s) with cancel and runs nothing more', async (body, async) => {
		const { program, out } = disposing(body, async);
		expect(await program.run('Main')).toMatchObject(DISPOSED);
		await wait(5);
		expect(out).toEqual([]);
		expect(program.isRunning).toBe(false);
		expect(await program.run('Show')).toMatchObject({ error: { number: 51 } });
	});

	it.each(['Host.Never', 'Loops'])('stops %s at once, and what is queued', async (body) => {
		const { program, out } = disposing(body, false);
		const main = program.run('Main');
		const queued = program.run('Show');
		await wait(20);
		const started = Date.now();
		program.dispose();
		program.dispose();
		expect(await main).toMatchObject(DISPOSED);
		expect(await queued).toMatchObject({ error: { number: 51 } });
		expect(Date.now() - started).toBeLessThan(500);
		expect(out).toEqual([]);
	});
});
