// Captured via Application.Run on desktop Excel 16.0.20625, Windows 64-bit.
// For each group run ProbePrecision in a new standard module. Every result
// passes through a Double variable and VBA's CStr before crossing COM.
import { expect, it } from 'vitest';
import { hostClass, vDbl, vStr } from '../runtime/index';
import { createInterpreter } from './program';

const groups = [
	{
		name: 'declarations, calls and stores',
		start: '9007199254740992#',
		cases: [
			['(a + 1#) - a', '1'],
			['a + b - a', '1'],
			['(a + n) - a', '1'],
			['(KLarge + 1#) - KLarge', '1'],
			['(KLarge + KOne) - a', '1'],
			['(KOther + 1#) - KOther', '1'],
			['(KLocal + 1#) - KLocal', '1'],
			['KSum - KLarge', '0'],
			['KDiff', '1'],
			['c - a', '0'],
			['(x + b) - x', '0'],
			['(a + b) - x', '0'],
			['(a + b) - CDbl(x)', '1'],
			['(a + b) - CDbl(a+b)', '1'],
			['(EchoValue(a) + b) - a', '1'],
			['(a + b) - EchoValue(a)', '1'],
			['AddOne(a) - a', '0'],
			['EchoValue(a+b) - a', '0'],
			['(a + CSng(b)) - a', '1'],
			['(a + 1# / 2#) - a', '0.5'],
			['(9007199254740992# + 1#) - a', '1'],
			['CLng((a+b) = a)', '-1'],
			['CLng((a+b) > a)', '0'],
			['(a+b)-(a-b)', '2'],
			['-(-a-b)-a', '1'],
		],
	},
	{
		name: 'rounding at the last intermediate bit',
		start: '18446744073709551616#',
		cases: [
			['(a + 1#)-a', '0'],
			['(a + 2#)-a', '2'],
			['(a + 3#)-a', '4'],
			['(a + 4#)-a', '4'],
			['(a + 5#)-a', '4'],
			['(a + 6#)-a', '6'],
			['(a + 7#)-a', '8'],
			['(a + 9#)-a', '8'],
			['(a + 11#)-a', '12'],
			['a - (a - 1#)', '1'],
			['a - (a - 3#)', '3'],
			['(EchoValue(a)+3#)-a', '4'],
			['(a + 3#)-EchoValue(a)', '4'],
			['((a + b)+b)-a', '0'],
			['(a + (b+b))-a', '2'],
			['(a + 3#)-(a + 1#)', '4'],
			['(a + 3#)-(a + 2#)', '2'],
			['((a+3#)/(a+1#)-1#)*a', '4'],
		],
	},
	{
		name: 'intrinsic and qualified arithmetic',
		start: '9007199254740992#',
		cases: [
			['Abs(-a-b) - a', '1'],
			['Fix(a+1.5) - a', '1'],
			['Int(-a-1.5) + a', '-2'],
			['Fix(-a-1.5) + a', '-1'],
			['Abs(a+0.5)-a', '0.5'],
			['Abs(x+b) - a', '0'],
			['(a+b)-Abs(x)', '0'],
			['VBA.Abs(a+b)-a', '0'],
			['VBA.Math.Abs(a+b)-a', '0'],
			['VBA.Fix(a+b)-a', '0'],
			['VBA.Int(a+b)-a', '0'],
		],
	},
	{
		name: 'integral rounding and signed zeros',
		start: '1#',
		cases: [
			['Int(a-1E-18)', '0'],
			['Fix(a-1E-18)', '0'],
			['VBA.Int(a-1E-18)', '1'],
			['VBA.Conversion.Int(a-1E-18)', '1'],
			['VBA.Fix(a-1E-18)', '1'],
			['Int(-a-1E-18)', '-2'],
			['Fix(-a+1E-18)', '-0'],
			['-(a-a)*a', '-0'],
			['(a-a)/(-a)', '-0'],
			['Abs(a+1E-18)-a', '9.75781955236954E-19'],
		],
	},
	{
		name: 'date conversions',
		start: '0.5',
		cases: [
			['Second(CDate(a / 86400 + 10 / 86400))', '10'],
			['Second(CDate((a / 86400) + (10 / 86400)))', '10'],
			['Second(CDate(EchoValue(a / 86400) + EchoValue(10 / 86400)))', '11'],
			['Second(CDate(EchoValue(a) / 86400 + 10 / 86400))', '10'],
			['Second(CDate(0.5 / 86400 + 10 / 86400))', '10'],
		],
	},
	{
		name: 'overflow and division errors',
		start: '1E+308',
		cases: [
			['(a+a)/a', '2'],
			['(a*10#)/a', '10'],
			['(a*10#)/10#/a', '1'],
			['(a*10#)-(a*10#)', '0'],
			['a*10#', 'E6'],
			['(a*10#)/0#', 'E11'],
			['(a-a)/(a-a)', 'E6'],
			['(a*10#)/a + 3#', '13'],
		],
	},
	{
		name: 'underflow',
		start: '1E-300',
		cases: [
			['(a*1E-30)/a * 1E30', '1'],
			['(a*1E-30)/(a*1E-30)', '1'],
			['(a*1E-30)/1E-30/a', '1'],
		],
	},
	{
		name: 'upper extended range',
		start: '1E+300',
		cases: [
			['a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a', '1'],
			['a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a', 'E6'],
		],
	},
	{
		name: 'lower extended range',
		start: '1E-300',
		cases: [
			['a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a', '1'],
			['a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a/a', '0'],
		],
	},
] as const;

function probe(start: string, cases: readonly (readonly [string, string])[]) {
	const statements = cases
		.map(
			([expression]) => ` d = 0#
 Err.Clear
 d = ${expression}
 If Err.Number <> 0 Then output = output & "E" & Err.Number & "," Else output = output & CStr(d) & ","`,
		)
		.join('\n');
	return `Option Explicit
Private Const KLarge As Double = 9007199254740992#
Private Const KOne As Double = 1#
Private Const KOther = 9007199254740992#
Private Const KSum As Double = KLarge + 1#
Private Const KDiff As Double = (KLarge + 1#) - KLarge
Private Function EchoValue(ByVal value As Double) As Double
 EchoValue = value
End Function
Private Function AddOne(ByVal value As Double) As Double
 AddOne = value + 1#
End Function
Public Function ProbePrecision() As String
 Const KLocal As Double = 9007199254740992#
 Dim a As Double, b As Double, c As Double, d As Double, x As Variant
 Dim n As Long, output As String
 a = KLarge
 b = 1#
 n = 1
 c = a + b
 x = a
 a = ${start}
 On Error Resume Next
${statements}
 ProbePrecision = output
End Function`;
}

it.each(groups)('matches Excel for $name', async ({ start, cases }) => {
	const source = probe(start, cases);
	const program = createInterpreter({ modules: [{ name: 'Probes', kind: 'standard', source }] });
	try {
		const result = await program.run('ProbePrecision');
		expect(result).toMatchObject({ ok: true });
		expect(result.value).toEqual(vStr(cases.map(([, expected]) => expected + ',').join('')));
	} finally {
		program.dispose();
	}
});

it('evaluates each typed function once and stops at the first failing operation', async () => {
	const seen: number[] = [];
	const bridge = hostClass<null>({
		name: 'Bridge',
		members: {
			Read: {
				get: async (_self, args) => {
					const n = args[0]!;
					if (n.vt !== 3) throw new Error('Long expected');
					seen.push(n.v);
					await Promise.resolve();
					return vDbl(n.v === 2 ? 1 : 2 ** 53);
				},
			},
		},
	})(null);
	const source = `Option Explicit
Function Measured(ByVal n As Long) As Double
 Measured = Bridge.Read(n)
End Function
Function Main() As String
 Dim x As Double
 x = Measured(1) + Measured(2) - Measured(3)
 Main = CStr(x)
 On Error Resume Next
 x = Measured(4) / 0# + Measured(5)
 Main = Main & ":" & Err.Number
End Function`;
	const program = createInterpreter({
		modules: [{ name: 'Probes', kind: 'standard', source }],
		globals: { Bridge: bridge },
	});
	try {
		expect(await program.run('Main')).toMatchObject({ ok: true, value: vStr('1:11') });
		expect(seen).toEqual([1, 2, 3, 4]);
	} finally {
		program.dispose();
	}
});
