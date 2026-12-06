// Untrusted macros end within their limits: endless loops stop at the step or time budget,
// unbounded recursion at the call depth, oversized strings and arrays at the allocation limits,
// and a cancelled signal stops a run that is waiting on its host. None of them hang.
import { describe, expect, it } from 'vitest';
import type { VbaExecLimits } from '../exec/index';
import { hostClass, vLng } from '../runtime/index';
import { createInterpreter } from './program';

const module = (source: string) => ({
	name: 'Module1',
	kind: 'standard' as const,
	source: source.replace(/\r?\n/g, '\r\n'),
});

const run = (source: string, limits: Partial<VbaExecLimits> = {}, entry = 'Main') =>
	createInterpreter({ modules: [module(source)], limits }).run(entry);

describe('limits', () => {
	it('stops an endless loop at the step limit', async () => {
		const r = await run('Sub Main()\n  Do\n  Loop\nEnd Sub\n', { maxSteps: 10_000 });
		expect(r).toMatchObject({ ok: false, status: 'limit' });
		expect(r.message).toContain('Step limit');
	});

	it('stops an endless loop at the time limit', async () => {
		const started = Date.now();
		const r = await run(
			'Sub Main()\n  Dim i As Long\n  Do\n    i = i + 1\n    If i > 1000 Then i = 0\n  Loop\nEnd Sub\n',
			{
				maxMillis: 50,
			},
		);
		expect(r).toMatchObject({ ok: false, status: 'limit' });
		expect(r.message).toContain('Time limit');
		expect(Date.now() - started).toBeLessThan(5_000);
	});

	it('stops an endless GoTo loop and an endless error handler loop', async () => {
		const goto = await run('Sub Main()\nTop:\n  GoTo Top\nEnd Sub\n', { maxSteps: 10_000 });
		expect(goto.status).toBe('limit');
		const resume = await run(
			'Sub Main()\n  On Error GoTo H\n  Err.Raise 5\n  Exit Sub\nH:\n  Resume\nEnd Sub\n',
			{
				maxSteps: 10_000,
			},
		);
		expect(resume.status).toBe('limit');
	});

	it('raises Out of stack space (28) at the call depth limit, trappable by a caller', async () => {
		const deep = await run('Sub Main()\n  Main\nEnd Sub\n', { maxCallDepth: 200 });
		expect(deep).toMatchObject({ ok: false, status: 'runtime', error: { number: 28 } });
		const trapped = await run(
			'Function Down(n As Long) As Long\n  Down = Down(n + 1)\nEnd Function\nFunction Main() As Long\n  On Error Resume Next\n  Main = Down(0)\n  Main = Err.Number\nEnd Function\n',
			{ maxCallDepth: 200 },
		);
		expect(trapped).toMatchObject({ ok: true, value: { vt: 3, v: 28 } });
	});

	it('stops a string that doubles without end at the string limit', async () => {
		const r = await run(
			'Sub Main()\n  Dim s As String\n  s = "x"\n  Do\n    s = s & s\n  Loop\nEnd Sub\n',
			{
				maxStringLength: 1 << 20,
			},
		);
		expect(r.ok).toBe(false);
		expect(r.error?.number).toBe(14);
	});

	it('stops oversized arrays at the element limit', async () => {
		const dim = await run(
			'Sub Main()\n  Dim a() As Long\n  ReDim a(1 To 100000, 1 To 100000)\nEnd Sub\n',
			{
				maxArrayElements: 1_000_000,
			},
		);
		expect(dim.ok).toBe(false);
		expect(dim.error?.number).toBe(7);
		const grow = await run(
			'Sub Main()\n  Dim a() As Long, n As Long\n  n = 1\n  Do\n    n = n * 2\n    ReDim Preserve a(n)\n  Loop\nEnd Sub\n',
			{ maxArrayElements: 1_000_000 },
		);
		expect(grow.ok).toBe(false);
		expect(grow.error?.number).toBe(7);
	});

	it('cancels a run waiting on its host through the program signal', async () => {
		const controller = new AbortController();
		const wait = hostClass<null>({
			name: 'Host',
			members: {
				Tick: { get: () => new Promise((resolve) => setTimeout(() => resolve(vLng(1)), 5)) },
			},
		})(null);
		const p = createInterpreter({
			modules: [
				module('Sub Main()\n  Dim n As Long\n  Do\n    n = n + Host.Tick\n  Loop\nEnd Sub\n'),
			],
			globals: { Host: wait },
			signal: controller.signal,
		});
		const pending = p.run('Main');
		setTimeout(() => controller.abort(), 30);
		expect(await pending).toMatchObject({ ok: false, status: 'cancel' });
	});

	it('stops waiting for a host that never answers at the time limit', async () => {
		const never = hostClass<null>({
			name: 'Host',
			members: { Hang: { get: () => new Promise(() => undefined) } },
		})(null);
		const p = createInterpreter({
			modules: [module('Sub Main()\n  Dim v\n  v = Host.Hang\nEnd Sub\n')],
			globals: { Host: never },
			limits: { maxMillis: 50 },
		});
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'limit' });
	});

	it('cancels a synchronous loop at the next check', async () => {
		const controller = new AbortController();
		controller.abort();
		const p = createInterpreter({
			modules: [module('Sub Main()\n  Do\n  Loop\nEnd Sub\n')],
			signal: controller.signal,
		});
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'cancel' });
	});

	it('cancels a loop that never waits when the same thread aborts the signal', async () => {
		const controller = new AbortController();
		const p = createInterpreter({
			modules: [module('Sub Main()\n  Dim i As Long\n  Do\n    i = i + 1\n  Loop\nEnd Sub\n')],
			signal: controller.signal,
			yieldMillis: 10,
		});
		const started = Date.now();
		setTimeout(() => controller.abort(), 30);
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'cancel' });
		expect(Date.now() - started).toBeLessThan(2_000);
	});

	it('cancels through isCancelled without yielding', async () => {
		let polls = 0;
		const p = createInterpreter({
			modules: [module('Sub Main()\n  Do\n  Loop\nEnd Sub\n')],
			isCancelled: () => ++polls > 3,
			yieldMillis: 0,
		});
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'cancel' });
	});

	it('keeps the time limit across big runtime operations', async () => {
		const started = Date.now();
		const r = await run(
			'Sub Main()\n  Dim s As String\n  Do\n    s = Replace(Space(2000000), " ", "ab")\n  Loop\nEnd Sub\n',
			{ maxMillis: 100 },
		);
		expect(r).toMatchObject({ ok: false, status: 'limit' });
		// One Replace of two million characters takes a few tens of milliseconds at most.
		expect(Date.now() - started).toBeLessThan(600);
	});

	it('stops a RegExp that backtracks catastrophically at the time limit, from the sandbox', async () => {
		const source = [
			'Function Main()',
			'  Dim re: Set re = CreateObject("VBScript.RegExp")',
			'  re.Pattern = "^(a+)+$"',
			'  On Error Resume Next',
			'  Main = re.Test(String(40, "a") & "!")',
			'End Function',
		].join('\n');
		const started = Date.now();
		const timed = await run(source, { maxMillis: 200, maxIterations: Number.MAX_SAFE_INTEGER });
		expect(timed).toMatchObject({ ok: false, status: 'limit' });
		expect(timed.message).toContain('Time limit');
		expect(Date.now() - started).toBeLessThan(2_000);
		// Without a tight time limit the search's own work limit ends it; On Error cannot trap it.
		const worked = await run(source);
		expect(worked).toMatchObject({ ok: false, status: 'limit' });
		expect(worked.message).toContain('RegExp work limit');
	});
});
