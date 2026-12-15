// Desktop Excel 16.0.20625. Every trial starts with n = 3 and a fresh
// CalcWorker. Return both the result and the caller's state to catch lost aliases.
import { describe, expect, it } from 'vitest';
import {
	MISSING,
	hostClass,
	placeArgs,
	placeArguments,
	vLng,
	vStr,
	type Ref,
	type Value,
	type VbaObject,
} from '../runtime/index';
import { createInterpreter } from './program';

const declaration =
	'Function Tweak(ByRef num As Long, Optional ByVal amount As Long = 2, Optional ByVal factor As Long = 1) As Long';
const worker = `Option Explicit
Public ${declaration}
 num = num * factor + amount
 Tweak = num
End Function
Public Function Pair(ByRef first As Long, ByRef second As Long, Optional ByVal delta As Long = 1) As Long
 first = first + 2
 second = second + first
 Pair = second
End Function
Public Sub Fill(ByRef nums() As Long, ByVal amount As Long)
 nums(1) = amount
End Sub
Public Sub Grow(ByRef nums() As Long)
 ReDim Preserve nums(1 To 3)
 nums(3) = 9
End Sub
Public Sub Reset(ByRef nums() As Long)
 ReDim nums(1 To 3)
 nums(1) = 9
End Sub
Public Sub Swap(ByRef nums() As Long)
 Dim scratch() As Long
 ReDim scratch(1 To 3)
 scratch(1) = 9
 nums = scratch
End Sub
Public Sub SetBag(ByRef bag As Variant)
 bag = Array(20, 30, 40)
End Sub
Public Sub GrowBag(ByRef bag As Variant)
 ReDim Preserve bag(2)
 bag(2) = 9
End Sub`;

const contract = `Option Explicit
Public ${declaration}
End Function
Public Sub Grow(ByRef nums() As Long)
End Sub`;

// Use different implementation names to verify late dispatch matches the
// names the caller sees in the interface.
const implementation = `Option Explicit
Implements ICalc
Private Function ICalc_Tweak(ByRef target As Long, Optional ByVal extra As Long = 2, Optional ByVal multiplier As Long = 1) As Long
 target = target * multiplier + extra
 ICalc_Tweak = target
End Function
Private Sub ICalc_Grow(ByRef data() As Long)
 ReDim Preserve data(1 To 3)
 data(3) = 9
End Sub`;

const scalarResult = 'CStr(outcome) & ":" & CStr(n)';
async function trial(
	statement: string,
	result = scalarResult,
	receiver = 'Object',
	globals: Record<string, VbaObject> = {},
) {
	const source = `Option Explicit
Private RunTrace As String
Private Function Mark(ByVal id As Long) As Long
 RunTrace = RunTrace & CStr(id)
 Mark = id
End Function
Private Function Mutate(ByRef x As Long) As Long
 x = 9
 Mutate = 7
End Function
Public Function Main() As String
 On Error GoTo Failed
 Dim obj As ${receiver}, n As Long, outcome As Long, bag As Variant, items() As Long
 Set obj = New CalcWorker
 ReDim items(1 To 2)
 items(1) = 3
 bag = Array(3, 4)
 n = 3
 ${statement}
 Main = ${result}
 Exit Function
Failed:
 Main = "E" & CStr(Err.Number)
End Function`;
	const modules = [
		{ kind: 'standard' as const, name: 'Probes', source },
		{
			kind: 'class' as const,
			name: 'CalcWorker',
			source: receiver === 'ICalc' ? implementation : worker,
		},
	];
	if (receiver === 'ICalc') modules.push({ kind: 'class', name: 'ICalc', source: contract });
	const program = createInterpreter({ modules, globals });
	try {
		const r = await program.run('Main');
		expect(r).toMatchObject({ ok: true });
		return r.value;
	} finally {
		program.dispose();
	}
}

describe('named arguments of late-bound VBA members', () => {
	it.each([
		['Tweak(factor:=2, amount:=4, num:=n)', '10:10'],
		['Tweak(NuM:=n)', '5:5'],
		['Tweak(n, factor:=2)', '8:8'],
		['Tweak(n, , 2)', '8:8'],
		['Tweak(num:=(n))', '5:3'],
		['Tweak(num:=n+0)', '5:3'],
		['Pair(second:=n, first:=n)', '10:10'],
		['Pair(n, second:=n)', '10:10'],
		['Pair(first:=n, second:=(n))', '8:5'],
		['Tweak(n,size:=4)', 'E448'],
		['Tweak(amount:=2)', 'E450'],
		['Tweak(,amount:=2)', 'E449'],
		['Tweak(n,num:=n)', 'E448'],
		['Pair(n,first:=n)', 'E450'],
		['Pair(delta:=4)', 'E449'],
		['Pair(second:=n)', 'E449'],
		['Pair(second:=n,delta:=5)', 'E450'],
	])('obj.%s', async (call, expected) => {
		expect(await trial('outcome = obj.' + call)).toEqual(vStr(expected));
	});

	it('passes a typed element by reference', async () => {
		expect(
			await trial('outcome=obj.Tweak(num:=items(1))', 'CStr(outcome) & ":" & CStr(items(1))'),
		).toEqual(vStr('5:5'));
	});

	it.each([
		['Fill nums:=items, amount:=9', 'items', '2:9'],
		['Grow nums:=items', 'items', '3:3'],
		['Reset nums:=items', 'items', '3:9'],
		['Swap nums:=items', 'items', '3:9'],
		['SetBag bag:=bag', 'bag', '2:30'],
		['GrowBag bag:=bag', 'bag', '2:4'],
	])('propagates array updates from obj.%s', async (call, name, expected) => {
		expect(await trial('obj.' + call, `CStr(UBound(${name})) & ":" & CStr(${name}(1))`)).toEqual(
			vStr(expected),
		);
	});

	it.each([
		['Object', '96'],
		['CalcWorker', '69'],
		['ICalc', '69'],
	])('evaluates arguments in the order of a %s call', async (type, order) => {
		const result = await trial(
			'outcome=obj.Tweak(factor:=Mark(9), amount:=Mark(6), num:=n)',
			scalarResult + ' & ":" & RunTrace',
			type,
		);
		expect(result).toEqual(vStr('33:33:' + order));
	});

	it('uses the interface parameter names even for typed arrays', async () => {
		expect(await trial('obj.Grow nums:=items', 'CStr(items(3))', 'ICalc')).toEqual(vStr('9'));
	});
});

it('awaits each named argument once and keeps the caller reference for the class', async () => {
	const order: number[] = [];
	const bridge = hostClass<null>({
		name: 'Bridge',
		members: {
			Mark: {
				get: async (_self, args) => {
					const id = args[0]!;
					if (id.vt !== 2) throw new Error('expected Integer');
					order.push(id.v);
					await Promise.resolve();
					order.push(-id.v);
					return id;
				},
			},
		},
	})(null);
	const result = await trial(
		'outcome=obj.Tweak(factor:=Bridge.Mark(9), amount:=Bridge.Mark(6), num:=n)',
		scalarResult,
		'Object',
		{ Bridge: bridge },
	);
	expect(result).toEqual(vStr('33:33'));
	expect(order).toEqual([9, -9, 6, -6]);
});

it('gives a public host named values at evaluation time, never live cells', async () => {
	const seen: Value[][] = [];
	const bridge = hostClass<null>({
		name: 'Bridge',
		members: {
			Echo: {
				params: ['before', 'after'],
				get: async (_self, args) => {
					seen.push([...args]);
					return args[0]!;
				},
			},
		},
	})(null);
	expect(
		await trial('outcome=Bridge.Echo(before:=n, after:=Mutate(n))', scalarResult, 'Object', {
			Bridge: bridge,
		}),
	).toEqual(vStr('3:9'));
	expect(seen).toEqual([[vLng(3), vLng(7)]]);
});

it('shares argument placement while retaining host Missing and internal null gaps', () => {
	const ref: Ref = { get: () => vLng(42), set: () => {} };
	const params = ['first', 'second'];
	const refs = placeArguments<Ref | null>([], new Map([['SECOND', ref]]), params, null);
	expect(refs[0]).toBeNull();
	expect(refs[1]).toBe(ref);
	expect(placeArgs([], new Map([['SECOND', vLng(42)]]), params)).toEqual([MISSING, vLng(42)]);
});
