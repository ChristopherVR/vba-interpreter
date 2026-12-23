// Desktop Excel 16.0.20625, 64-bit Windows. Run MeasureCurrency in a fresh
// standard module for each group. Returning VarType and CStr as text keeps
// COM conversions out of the comparison.
import { expect, it } from 'vitest';
import { vStr } from '../runtime/index';
import { createInterpreter } from './program';

const groups = [
	{
		name: 'small fractions and typed operands',
		money: '0.1',
		small: '0.00006#',
		big: '9007199254740992#',
		cases: [
			['money + small', '6=0.1001'],
			['money * 1!', '5=0.1'],
			['money * 1', '6=0.1'],
			['(money / 1#) - CDbl(money)', '5=-5.54975987041018E-18'],
			['(money * 1#) - CDbl(money)', '5=-5.54975987041018E-18'],
			['money * 1! - CDbl(money)', '5=-5.54975987041018E-18'],
			['(money / 1) - CDbl(money)', '5=-5.54975987041018E-18'],
			['(big + 1#) / money - big / money', '5=10'],
			['(big + 1#) * money - big * money', '5=0.0999755859375'],
			['(money*(big+1#))-(money*big)', '5=0.0999755859375'],
			['(money / 3#)*3# - CDbl(money)', '5=-5.54298360683214E-18'],
			['(PassCur(money) / 3#)*3# - CDbl(money)', '5=-5.54298360683214E-18'],
			['(money / other) - CDbl(money)/CDbl(other)', '5=-7.60502771868232E-15'],
		],
	},
	{
		name: 'precision above 2^53 scaled units and Variant boundaries',
		money: '900719925474.0995',
		small: '1#',
		big: '900719925474#',
		cases: [
			['CDbl(money)-big', '5=0.0994873046875'],
			['CDbl(vm)-big', '5=0.0994873046875'],
			['VBA.CDbl(money)-big', '5=0.099609375'],
			['PassDbl(money)-big', '5=0.0994873046875'],
			['PassDbl(vm)-big', '5=0.0994873046875'],
			['PassDbl(vm * 1#)-big', '5=0.099609375'],
			['(vs * money)-big', '5=0.099609375'],
			['(money * small)-big', '5=9.95000004768372E-02'],
			['(vm / other) - big * 10000#', '5=996'],
			['(money / other) - big * 10000#', '5=995'],
			['CCur(other / 2#)', '6=0'],
			['VBA.CCur(other / 2#)', '6=0.0001'],
			['PassCur(other / 2#)', '6=0'],
			['CCur(Abs(-other / 2#))', '6=0'],
			['CCur(-other / 2#)', '6=0'],
			['CCur(1# / 20000#)', '6=0'],
			['PassCur(1# / 20000#)', '6=0'],
			['CCur(CDbl(1# / 20000#))', '6=0.0001'],
			['CCur(1# + (other / 2#))', '6=1'],
			['CCur(1# + (3# / 20000#))', '6=1.0002'],
			['small + other/2# + money - money', '6=1'],
			['(other/2#) + money - money', '6=0'],
			['(other/2#) + vm - vm', '6=0.0001'],
			['money - (other/2#) - money', '6=0'],
			['vm - (other/2#) - vm', '6=-0.0001'],
		],
	},
	{
		name: 'values near Currency overflow',
		money: '922337203685477.5806',
		small: '0.00006#',
		big: '922337203685477#',
		cases: [
			['(money / 1#) - CDbl(money)', '5=-0.04437255859375'],
			['(money * 1#)-big', '5=0.58062744140625'],
			['CCur(CDbl(money)) - money', 'E6'],
			['CCur(money / 1#) - money', '6=0'],
			['CCur(money * 1#) - money', '6=0'],
			['((money - other)*1#)-big', '5=0.58050537109375'],
			['((money + other)/1#)-big', '5=0.5806884765625'],
			['-money / 1# + big', '5=-0.58062744140625'],
		],
	},
	{
		name: 'stores, signed ties and runtime errors',
		money: '900719925474.0995',
		small: '0.0001#',
		big: '900719925474#',
		cases: [
			['saved', '6=0'],
			['stored(1)', '6=0.0002'],
			['d-big', '5=0.0994873046875'],
			['CCur(-3# / 20000#)', '6=-0.0002'],
			['CCur(-5# / 20000#)', '6=-0.0002'],
			['CCur(-7# / 20000#)', '6=-0.0004'],
			['CCur(0.00005#)', '6=0.0001'],
			['CCur(3# / 20000#)', '6=0.0002'],
			['CCur(small / 2#)', '6=0.0001'],
			['CCur(other / 2# + small)', '6=0.0002'],
			['(money + small / 2#) - money', '6=0.0001'],
			['(money + 1#)*1# - big', '5=1.09950000047684'],
			['CDbl(Null)', 'E94'],
			['CDbl(CVErr(4711))', '5=4711'],
			['CCur(1# / (big * big))', '6=0'],
			['CCur(big * big)', 'E6'],
			['CCur(0# / (small - small))', 'E6'],
			['CCur(money / (small - small))', 'E11'],
		],
	},
	{
		name: 'rounding at mathematical function boundaries',
		money: '0.1',
		small: '1E-18',
		big: '9007199254740992#',
		cases: [
			['Sqr(1# + small) - Sqr(1#)', '5=0'],
			['Exp(1# + small) - Exp(1#)', '5=0'],
			['Log(1# + small) - Log(1#)', '5=0'],
			['Sin(1# + small) - Sin(1#)', '5=0'],
			['Cos(1# + small) - Cos(1#)', '5=0'],
			['Tan(1# + small) - Tan(1#)', '5=0'],
			['Atn(1# + small) - Atn(1#)', '5=0'],
			['(Sqr(2#) * Sqr(2#)) - 2#', '5=2.73435787900844E-16'],
			['(Sqr(3#) * Sqr(3#)) - 3#', '5=-3.47595216498853E-16'],
			['(Sqr(5#) * Sqr(5#)) - 5#', '5=4.85722573273506E-16'],
			['((2# ^ 0.5) * (2# ^ 0.5)) - 2#', '5=2.73435787900844E-16'],
			['(1# + small) ^ 2# - 1#', '5=0'],
			['Sqr(-1#)', 'E5'],
			['Log(0#)', 'E5'],
			['Log(-1#)', 'E5'],
			['Exp(710#)', 'E6'],
			['0# ^ -1#', 'E5'],
			['(-2#) ^ 0.5', 'E5'],
			['Int(1#-small)', '5=0'],
			['Sgn(1# + small - 1#)', '2=1'],
			['(big+1#) / vm - big / vm', '5=0'],
			['(big+1#) * vm - big * vm', '5=0'],
		],
	},
] as const;

function probe({ money, small, big, cases }: (typeof groups)[number]): string {
	const statements = cases
		.map(
			([e]) => ` Err.Clear
 v = ${e}
 If Err.Number Then line = line & "E" & Err.Number & "|" Else line = line & VarType(v) & "=" & CStr(v) & "|"`,
		)
		.join('\n');
	return `Option Explicit
Private Function PassCur(ByVal x As Currency) As Currency
 PassCur = x
End Function
Private Function PassDbl(ByVal x As Double) As Double
 PassDbl = x
End Function
Public Function MeasureCurrency() As String
 Dim money As Currency, other As Currency, big As Double, small As Double
 Dim saved As Currency, stored(1) As Currency, d As Double
 Dim vm As Variant, vs As Variant, v As Variant, line As String
 money = CCur("${money}")
 other = CCur("0.0001")
 small = ${small}
 big = ${big}
 vm = money
 vs = small
 d = money
 saved = other / 2#
 stored(1) = 3# / 20000#
 On Error Resume Next
${statements}
 MeasureCurrency = line
End Function`;
}

it.each(groups)('matches Excel for $name', async (group) => {
	const source = probe(group);
	const program = createInterpreter({ modules: [{ name: 'Probes', kind: 'standard', source }] });
	try {
		const result = await program.run('MeasureCurrency');
		expect(result).toMatchObject({ ok: true });
		expect(result.value).toEqual(vStr(group.cases.map(([, expected]) => expected + '|').join('')));
	} finally {
		program.dispose();
	}
});

// Observed on desktop Excel 16.0.20625: early-bound calls and Property Let to Currency
// parameters round extended Double intermediates directly to Currency, while late-bound
// (Object, Variant, CallByName) calls box arguments as Double first.
it('matches Excel for early-bound and late-bound Currency parameter conversions', async () => {
	const cls = `Option Explicit
Public LastCur As Currency
Public Function TakeCur(ByVal x As Currency) As String
 TakeCur = VarType(x) & "=" & CStr(x)
End Function
Public Property Let CurProp(ByVal x As Currency)
 LastCur = x
End Property
Public Property Let IndexedCur(ByVal i As Long, ByVal x As Currency)
 LastCur = x
End Property`;
	const mod = `Option Explicit
Public Function MeasureLateCurrency() As String
 Dim early As CTarget, late As Object, v As Variant, other As Currency, r As String
 Set early = New CTarget
 Set late = early
 Set v = early
 other = 0.0001@
 r = early.TakeCur(other / 2#) & "|" & late.TakeCur(other / 2#) & "|" & v.TakeCur(other / 2#)
 r = r & "|" & CallByName(early, "TakeCur", VbMethod, other / 2#)
 early.CurProp = other / 2#: r = r & "|" & CStr(early.LastCur)
 late.CurProp = other / 2#: r = r & "|" & CStr(early.LastCur)
 early.IndexedCur(1) = other / 2#: r = r & "|" & CStr(early.LastCur)
 late.IndexedCur(1) = other / 2#: r = r & "|" & CStr(early.LastCur)
 r = r & "|" & early.TakeCur(1# / 20000#) & "|" & late.TakeCur(1# / 20000#)
 MeasureLateCurrency = r
End Function`;
	const program = createInterpreter({
		modules: [
			{ name: 'CTarget', kind: 'class', source: cls },
			{ name: 'Probes', kind: 'standard', source: mod },
		],
	});
	try {
		const result = await program.run('MeasureLateCurrency');
		expect(result).toMatchObject({ ok: true });
		expect(result.value).toEqual(
			vStr('6=0|6=0.0001|6=0.0001|6=0.0001|0|0.0001|0|0.0001|6=0|6=0.0001'),
		);
	} finally {
		program.dispose();
	}
});
