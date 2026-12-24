// CPU-heavy macros through the interpreter, for comparison with other executors (the VBA-to-JS
// compiler runs the same sources). Not shipped. Run from source with Bun (`bun run bench`), or the
// built package with Node (`bun run build && node --experimental-strip-types bench/interp.bench.ts
// --dist`). Each case reports the cold run (bind, compile and the first run) and the best of
// several warm runs: wall time and statements per second (the guard's step count). Every result is
// checked against the value Excel gives.
import type { Value, VbaObject } from '../src/runtime/index';

const dist = process.argv.includes('--dist');
const runtime = (await import(
	dist ? '../dist/runtime/index.js' : '../src/runtime/index'
)) as typeof import('../src/runtime/index');
const { createInterpreter } = (await import(
	dist ? '../dist/interp/index.js' : '../src/interp/index'
)) as typeof import('../src/interp/index');
const { hostClass } = runtime;

interface Case {
	readonly name: string;
	readonly source: string;
	/** The result as `String(value.v)`. */
	readonly expected: string;
	readonly globals?: Record<string, VbaObject>;
	/** The source of a class module `Counter`. */
	readonly classModule?: string;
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

const COUNTER =
	'Private m As Long\nPublic Property Get Total() As Long\n  Total = m\nEnd Property\nPublic Property Let Total(ByVal v As Long)\n  m = v\nEnd Property\nPublic Sub Add(ByVal n As Long)\n  m = m + n\nEnd Sub\n';

const CASES: Case[] = [
	{
		name: 'string concat loop (100k)',
		expected: '901',
		source:
			'Function Main() As Long\n  Dim s As String, i As Long\n  For i = 1 To 100000\n    s = s & Chr$(65 + i Mod 26)\n    If Len(s) > 1000 Then s = ""\n  Next\n  Main = Len(s)\nEnd Function\n',
	},
	{
		name: 'nested loops over a 300x300 array',
		expected: '1019261250',
		source:
			'Function Main() As Double\n  Dim a(1 To 300, 1 To 300) As Double, i As Long, j As Long, t As Double\n  For i = 1 To 300\n    For j = 1 To 300\n      a(i, j) = i * j\n    Next\n  Next\n  For i = 1 To 300\n    For j = 1 To 300\n      t = t + a(i, j) / 2\n    Next\n  Next\n  Main = t\nEnd Function\n',
	},
	{
		name: 'recursive fib(24)',
		expected: '46368',
		source:
			'Function Fib(ByVal n As Long) As Long\n  If n < 2 Then\n    Fib = n\n  Else\n    Fib = Fib(n - 1) + Fib(n - 2)\n  End If\nEnd Function\nFunction Main() As Long\n  Main = Fib(24)\nEnd Function\n',
	},
	{
		name: 'bubble sort of 1500 Variants',
		expected: '0',
		source:
			'Function Main() As Long\n  Dim a() As Variant, i As Long, j As Long, t As Variant, n As Long\n  n = 1500\n  ReDim a(1 To n)\n  For i = 1 To n\n    a(i) = (i * 7919) Mod 1000\n  Next\n  For i = 1 To n - 1\n    For j = 1 To n - i\n      If a(j) > a(j + 1) Then t = a(j): a(j) = a(j + 1): a(j + 1) = t\n    Next\n  Next\n  Main = a(1)\nEnd Function\n',
	},
	{
		name: 'empty For (300k)',
		expected: '300001',
		source:
			'Function Main() As Double\n  Dim i As Long\n  For i = 1 To 300000\n  Next\n  Main = i\nEnd Function\n',
	},
	{
		name: 'arithmetic on Long (100k)',
		expected: '300000',
		source:
			'Function Main() As Double\n  Dim i As Long, k As Long, t As Long\n  For i = 1 To 100000\n    k = i Mod 7 + 2\n    t = t + k * 2 - k - k + 3\n  Next\n  Main = t\nEnd Function\n',
	},
	{
		name: 'Do While and If (100k)',
		expected: '33333',
		source:
			'Function Main() As Double\n  Dim i As Long, n As Long\n  Do While i < 100000\n    i = i + 1\n    If i Mod 3 = 0 Then n = n + 1\n  Loop\n  Main = n\nEnd Function\n',
	},
	{
		name: 'Sub calls (100k)',
		expected: '100001',
		source:
			'Sub Nop()\nEnd Sub\nFunction Main() As Double\n  Dim i As Long\n  For i = 1 To 100000\n    Nop\n  Next\n  Main = i\nEnd Function\n',
	},
	{
		name: 'Function calls, ByVal (100k)',
		expected: '100002',
		source:
			'Function Plus(ByVal a As Long, ByVal b As Long) As Long\n  Plus = a + b\nEnd Function\nFunction Main() As Double\n  Dim i As Long, t As Long\n  For i = 1 To 100000\n    t = Plus(i, 2)\n  Next\n  Main = t\nEnd Function\n',
	},
	{
		name: 'Function calls, ByRef (100k)',
		expected: '100000',
		source:
			'Function Plus(a As Long, b As Long) As Long\n  Plus = a + b\nEnd Function\nFunction Main() As Double\n  Dim i As Long, t As Long, z As Long\n  For i = 1 To 100000\n    t = Plus(i, z)\n  Next\n  Main = t\nEnd Function\n',
	},
	{
		name: 'one-dimensional array (100k)',
		expected: '50050000',
		source:
			'Function Main() As Double\n  Dim a(1 To 100) As Long, i As Long, k As Long, t As Long\n  For i = 1 To 100000\n    k = i Mod 100 + 1\n    a(k) = a(k) + 1\n    t = t + a(k)\n  Next\n  Main = t\nEnd Function\n',
	},
	{
		name: 'property and method of a class (50k)',
		expected: '100000',
		source:
			'Function Main() As Double\n  Dim c As New Counter, i As Long\n  For i = 1 To 50000\n    c.Total = c.Total + 1\n    c.Add 1\n  Next\n  Main = c.Total\nEnd Function\n',
		classModule: COUNTER,
	},
	{
		name: 'host member calls (sync host, 100k)',
		source: HOST_LOOP,
		expected: '100000',
		globals: { Host: sync },
	},
	{
		name: 'host member calls (async host, 100k)',
		source: HOST_LOOP,
		expected: '100000',
		globals: { Host: async },
	},
];

const RUNS = 5;

console.log(
	`${dist ? 'dist' : 'source'} on ${typeof Bun === 'undefined' ? `Node ${process.version}` : `Bun ${Bun.version}`}`,
);
console.log(
	`${'case'.padEnd(40)} ${'cold ms'.padStart(8)} ${'warm ms'.padStart(8)} ${'steps'.padStart(9)} ${'steps/s'.padStart(12)}`,
);
for (const c of CASES) {
	const coldStart = performance.now();
	const program = createInterpreter({
		modules: [
			{ name: 'Module1', kind: 'standard', source: c.source.replace(/\n/g, '\r\n') },
			...(c.classModule
				? [
						{
							name: 'Counter',
							kind: 'class' as const,
							source: c.classModule.replace(/\n/g, '\r\n'),
						},
					]
				: []),
		],
		...(c.globals ? { globals: c.globals } : {}),
	});
	let cold = 0;
	let best = Infinity;
	let steps = 0;
	for (let i = 0; i <= RUNS; i++) {
		const started = performance.now();
		const r = await program.run('Main');
		const ms = performance.now() - started;
		if (r.status !== 'completed')
			throw new Error(`${c.name}: ${r.status} ${r.error?.description ?? r.message ?? ''}`);
		const got = String(r.value?.v);
		if (got !== c.expected) throw new Error(`${c.name}: got ${got}, expected ${c.expected}`);
		if (i === 0) cold = performance.now() - coldStart;
		else best = Math.min(best, ms);
		steps = r.steps ?? 0;
	}
	const rate = Math.round((steps / best) * 1000);
	console.log(
		`${c.name.padEnd(40)} ${cold.toFixed(1).padStart(8)} ${best.toFixed(1).padStart(8)} ${String(steps).padStart(9)} ${rate.toLocaleString('en-US').padStart(12)}`,
	);
}
