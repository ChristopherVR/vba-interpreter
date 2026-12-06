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
	'Sub Polite()',
	'    Do: DoEvents: Loop',
	'End Sub',
	'Sub Trapped()',
	'    On Error Resume Next',
	'    Do: Loop',
	'End Sub',
].join('\r\n');

const summary = (r: VbaRunResult) =>
	`ok=${r.ok} aborted=${r.aborted ?? '-'} error=${r.error?.number}: ${r.error?.description}`;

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

// Cancellation: abort the signal (a Stop button). The run sees it when it next waits for the
// host (DoEvents, an asynchronous member); a loop that never waits runs on the caller's thread
// until a limit stops it, so run untrusted code in a Worker you can terminate.
const controller = new AbortController();
const cancellable = createInterpreter({
	modules: [{ name: 'Module1', kind: 'standard', source }],
	signal: controller.signal,
});
setTimeout(() => controller.abort(), 20);
console.log(summary(await cancellable.run('Polite')));
