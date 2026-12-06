// CPU-heavy macros through the interpreter, for comparison with other executors (the VBA-to-JS
// compiler runs the same sources). Not shipped. Run: `bun bench/interp.bench.ts` (or with node
// through a TypeScript loader). Reports the best of several runs: statements per second (the
// interpreter's step count) and wall time.
import { hostClass, type Value } from '../src/runtime/index';
import { createInterpreter } from '../src/interp/index';

interface Case {
	readonly name: string;
	readonly source: string;
	readonly globals?: Record<string, import('../src/runtime/index').VbaObject>;
}

const sync = hostClass<null>({ name: 'Host', members: { Id: { get: (_s, a) => a[0] as Value } } })(
	null,
);
const async = hostClass<null>({
	name: 'Host',
	members: { Id: { get: async (_s, a) => a[0] as Value } },
})(null);

const HOST_LOOP =
	'Function Main() As Long\n  Dim i As Long, t As Long\n  For i = 1 To 100000\n    t = t + Host.Id(1)\n  Next\n  Main = t\nEnd Function\n';

const CASES: Case[] = [
	{
		name: 'string concat loop (100k)',
		source:
			'Function Main() As Long\n  Dim s As String, i As Long\n  For i = 1 To 100000\n    s = s & Chr$(65 + i Mod 26)\n    If Len(s) > 1000 Then s = ""\n  Next\n  Main = Len(s)\nEnd Function\n',
	},
	{
		name: 'nested loops over a 300x300 array',
		source:
			'Function Main() As Double\n  Dim a(1 To 300, 1 To 300) As Double, i As Long, j As Long, t As Double\n  For i = 1 To 300\n    For j = 1 To 300\n      a(i, j) = i * j\n    Next\n  Next\n  For i = 1 To 300\n    For j = 1 To 300\n      t = t + a(i, j) / 2\n    Next\n  Next\n  Main = t\nEnd Function\n',
	},
	{
		name: 'recursive fib(24)',
		source:
			'Function Fib(ByVal n As Long) As Long\n  If n < 2 Then\n    Fib = n\n  Else\n    Fib = Fib(n - 1) + Fib(n - 2)\n  End If\nEnd Function\nFunction Main() As Long\n  Main = Fib(24)\nEnd Function\n',
	},
	{
		name: 'bubble sort of 1500 Variants',
		source:
			'Function Main() As Long\n  Dim a() As Variant, i As Long, j As Long, t As Variant, n As Long\n  n = 1500\n  ReDim a(1 To n)\n  For i = 1 To n\n    a(i) = (i * 7919) Mod 1000\n  Next\n  For i = 1 To n - 1\n    For j = 1 To n - i\n      If a(j) > a(j + 1) Then t = a(j): a(j) = a(j + 1): a(j + 1) = t\n    Next\n  Next\n  Main = a(1)\nEnd Function\n',
	},
	{ name: 'host member calls (sync host, 100k)', source: HOST_LOOP, globals: { Host: sync } },
	{ name: 'host member calls (async host, 100k)', source: HOST_LOOP, globals: { Host: async } },
];

const RUNS = 5;

for (const c of CASES) {
	const program = createInterpreter({
		modules: [{ name: 'Module1', kind: 'standard', source: c.source.replace(/\n/g, '\r\n') }],
		...(c.globals ? { globals: c.globals } : {}),
	});
	let best = Infinity;
	let steps = 0;
	let value = '';
	for (let i = 0; i < RUNS; i++) {
		const started = performance.now();
		const r = await program.run('Main');
		const ms = performance.now() - started;
		if (!r.ok) throw new Error(`${c.name}: ${r.error?.description ?? r.aborted}`);
		best = Math.min(best, ms);
		steps = r.steps ?? 0;
		value = String(r.value?.v);
	}
	const rate = Math.round((steps / best) * 1000);
	console.log(
		`${c.name.padEnd(40)} ${best.toFixed(1).padStart(8)} ms  ${String(steps).padStart(9)} steps  ${rate.toLocaleString('en-US').padStart(12)} steps/s  = ${value}`,
	);
}
