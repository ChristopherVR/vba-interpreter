import { createInterpreter, DEFAULT_EXEC_LIMITS, type VbaRunResult } from 'vba-interpreter';
import { vLng } from 'vba-interpreter/runtime';

const source = [
	'Sub Forever()',
	'    Do: Loop',
	'End Sub',
	'Sub Deep(ByVal n As Long)',
	'    Deep n + 1',
	'End Sub',
	'Sub BigString()',
	'    Dim s As String: s = "x"',
	'    Do: s = s & s: Loop',
	'End Sub',
	'Sub Trapped()',
	'    On Error Resume Next',
	'    Do: Loop',
	'End Sub',
].join('\r\n');

const summary = (r: VbaRunResult) =>
	`${r.status}: ${r.message ?? `error ${r.error?.number}, ${r.error?.description}`}`;

// The defaults, which every run gets unless it overrides them.
for (const [name, value] of Object.entries(DEFAULT_EXEC_LIMITS)) console.log(`${name}: ${value}`);

const program = createInterpreter({
	modules: [{ name: 'Module1', kind: 'standard', source }],
	limits: { maxSteps: 100_000, maxCallDepth: 200, maxStringLength: 1_000_000 },
});

// Every statement and loop iteration counts against maxSteps.
console.log(summary(await program.run('Forever')));
// Recursion stops with error 28 at maxCallDepth.
console.log(summary(await program.run('Deep', [vLng(1)])));
// Allocations raise the error VBA raises when memory runs out (14: Out of string space).
console.log(summary(await program.run('BigString')));
// A limit abort is never trappable: On Error cannot keep a runaway macro alive.
console.log(summary(await program.run('Trapped')));

// maxMillis bounds the wall-clock time of one run.
const timed = createInterpreter({
	modules: [{ name: 'Module1', kind: 'standard', source }],
	limits: { maxMillis: 50 },
});
console.log(summary(await timed.run('Forever')));

// Cancellation: abort the signal (a Stop button). A loop that never waits still yields to the
// event loop every yieldMillis (default 100), so the timer below gets to run and the macro stops.
const controller = new AbortController();
const cancellable = createInterpreter({
	modules: [{ name: 'Module1', kind: 'standard', source }],
	signal: controller.signal,
	yieldMillis: 10,
});
setTimeout(() => controller.abort(), 20);
console.log(summary(await cancellable.run('Forever')));

// isCancelled is read synchronously, so a controller on another thread can stop a macro without
// waiting for a yield (here a flag in shared memory, as a page would set it for a Worker).
const flags = new Int32Array(new SharedArrayBuffer(4));
const stoppable = createInterpreter({
	modules: [{ name: 'Module1', kind: 'standard', source }],
	isCancelled: () => Atomics.load(flags, 0) !== 0,
	yieldMillis: 0,
});
Atomics.store(flags, 0, 1);
console.log(summary(await stoppable.run('Forever')));
