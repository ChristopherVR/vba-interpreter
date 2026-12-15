import { expect, it } from 'vitest';
import { createInterpreter } from '../index';
import { vLng, vStr, type VbaLimits } from '../runtime/index';
import { libraryEntry } from '../semantic/index';

async function run(source: string, limits: Partial<VbaLimits> = {}) {
	const program = createInterpreter({
		modules: [{ name: 'Plain', kind: 'standard', basic: true, source }],
		limits,
	});
	try {
		return await program.run('Main');
	} finally {
		program.dispose();
	}
}

it.each([0, 1])('matches Dim and ReDim bounds with Option Base %i', async (base) => {
	const source = `Option Compatible
Option Base ${base}
Option Explicit
Function Main()
 Dim fixed(2,3) As Variant, vector() As Integer, a As Variant, b As Variant, n As Integer
 n = 2
 ReDim vector(n)
 a = DimArray(n, n+1)
 a(n,3) = "end"
 a(${base},${base}) = "start"
 b = a
 b(n,3) = "copy"
 Main = LBound(fixed,2) & ":" & UBound(fixed,2) & ":" & LBound(vector) & ":" & UBound(vector)
 Main = Main & ":" & LBound(a,2) & ":" & UBound(a,2) & ":" & a(${base},${base}) & ":" & a(n,3) & ":" & b(n,3)
End Function`;
	expect(await run(source)).toMatchObject({
		ok: true,
		value: vStr(base + ':3:' + base + ':2:' + base + ':3:start:end:copy'),
	});
});

it('allocates Empty values and preserves elements when resizing a Variant matrix', async () => {
	const source = `Option VBASupport 0
Option Explicit
Function Main()
 Dim a, v, count As Integer
 a = DimArray(2,2,4)
 For Each v In a
  If IsEmpty(v) Then count = count + 1
 Next v
 a(2,2,4) = 3
 ReDim Preserve a(2,2,5)
 Main = count & ":" & a(2,2,4) & ":" & IsEmpty(a(2,2,5))
End Function`;
	expect(await run(source)).toMatchObject({ ok: true, value: vStr('45:3:True') });
});

it('uses empty Variant sequences and does not change VBA.Array', async () => {
	const source = `Option Base 1
Function Main()
 Dim a, b
 a = DimArray()
 b = VBA.Array(8)
 Main = IsArray(a) & ":" & TypeName(a) & ":" & (UBound(a)-LBound(a)+1) & ":" & LBound(b)
End Function`;
	expect(await run(source)).toMatchObject({ ok: true, value: vStr('True:Variant():0:0') });
	expect(libraryEntry('DimArray')).toBeUndefined();
});

it('evaluates dimension expressions once in source order', async () => {
	const source = `Dim n As Integer
Function NextIndex() As Integer
 n = n + 1
 NextIndex = n
End Function
Function Main()
 Dim a
 a = DimArray(NextIndex(),NextIndex())
 Main = UBound(a,1)*10 + UBound(a,2)
End Function`;
	expect(await run(source)).toMatchObject({ ok: true, value: vLng(12) });
});

it.each([
	['DimArray(-1)', 9],
	['DimArray(1,1,1)', 9],
	['DimArray(3,2)', 7],
	['DimArray(2147483647,2147483647)', 7],
] as const)('checks dimensions before allocating %s', async (expr, number) => {
	const source = 'Function Main()\n Main = ' + expr + '\nEnd Function';
	expect(await run(source, { maxArrayRank: 2, maxArrayElements: 10 })).toMatchObject({
		status: 'runtime',
		error: { number },
	});
});

it.each(['DimArray(1,,2)', 'VBA.DimArray(1)'])('rejects %s before allocating', async (expr) => {
	const source = 'Option Explicit\nFunction Main()\n Main = ' + expr + '\nEnd Function';
	expect(await run(source)).toMatchObject({ status: 'compile' });
});
