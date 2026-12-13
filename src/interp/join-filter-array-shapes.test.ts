import { expect, it } from 'vitest';

import { createInterpreter } from '../index';
import { repr } from '../runtime/office-capture/probe';

// Captured from desktop Excel 16.0 (en-US) with the repository's capture-excel.ps1.
// A leading ! introduces a tiny body, with its result in v, as in that capture harness.
// The expected text records the type and bounds, not just item values.
const cases = [
	['LBound(Filter(Array(), "missing"))', 'ERR:9'],
	['UBound(Filter(Array(), "missing"))', 'ERR:9'],
	['Join(Array())', 'String|'],
	['LBound(Filter(Split(""), "missing"))', 'Long|0'],
	['UBound(Filter(Split(""), "missing"))', 'Long|-1'],
	['Join(Split(""))', 'String|'],
	['LBound(Filter(Filter(Array("a"), "missing"), "missing"))', 'Long|0'],
	['UBound(Filter(Filter(Array("a"), "missing"), "missing"))', 'Long|-1'],
	['Join(Filter(Array("a"), "missing"))', 'String|'],
	['LBound(Filter(Filter(Array(), "missing"), "missing"))', 'ERR:9'],
	['UBound(Filter(Filter(Array(), "missing"), "missing"))', 'ERR:9'],
	['Join(Filter(Array(), "missing"))', 'String|'],
	['LBound(Filter(Array("a"), "missing"))', 'Long|0'],
	['UBound(Filter(Array("a"), "missing"))', 'Long|-1'],
	['Join(Array("a"))', 'String|a'],
	['!Dim a(1 To 2) As Long: v = Join(a)', 'ERR:5'],
	['!Dim a(1 To 2) As Long: v = Join(a, Null)', 'ERR:5'],
	['!Dim a(1 To 2) As Long: v = Filter(a, "a")', 'ERR:13'],
	['!Dim a(1 To 2) As Long: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a(1 To 2) As Long: v = Filter(a, Null)', 'ERR:94'],
	['!Dim a() As Long: v = Join(a)', 'String|'],
	['!Dim a() As Long: v = Join(a, Null)', 'String|'],
	['!Dim a() As Long: v = Filter(a, "a")', 'String()|ERR:9'],
	['!Dim a() As Long: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a() As Long: v = Filter(a, Null)', 'ERR:94'],
	['!Dim a(1 To 2) As Double: v = Join(a)', 'ERR:5'],
	['!Dim a(1 To 2) As Double: v = Join(a, Null)', 'ERR:5'],
	['!Dim a(1 To 2) As Double: v = Filter(a, "a")', 'ERR:13'],
	['!Dim a(1 To 2) As Double: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a(1 To 2) As Double: v = Filter(a, Null)', 'ERR:94'],
	['!Dim a() As Double: v = Join(a)', 'String|'],
	['!Dim a() As Double: v = Join(a, Null)', 'String|'],
	['!Dim a() As Double: v = Filter(a, "a")', 'String()|ERR:9'],
	['!Dim a() As Double: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a() As Double: v = Filter(a, Null)', 'ERR:94'],
	['!Dim a() As Variant: v = Join(a)', 'String|'],
	['!Dim a() As Variant: v = Join(a, Null)', 'String|'],
	['!Dim a() As Variant: v = Filter(a, "a")', 'String()|ERR:9'],
	['!Dim a() As Variant: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a() As Variant: v = Filter(a, Null)', 'ERR:94'],
	['!Dim a() As String: v = Join(a)', 'String|'],
	['!Dim a() As String: v = Join(a, Null)', 'String|'],
	['!Dim a() As String: v = Filter(a, "a")', 'String()|ERR:9'],
	['!Dim a() As String: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a() As String: v = Filter(a, Null)', 'ERR:94'],
	['!Dim a(1 To 1, 1 To 2) As String: v = Join(a)', 'ERR:5'],
	['!Dim a(1 To 1, 1 To 2) As String: v = Join(a, Null)', 'ERR:5'],
	['!Dim a(1 To 1, 1 To 2) As String: v = Filter(a, "a")', 'ERR:13'],
	['!Dim a(1 To 1, 1 To 2) As String: v = Filter(a, "a", Null)', 'ERR:94'],
	['!Dim a(1 To 1, 1 To 2) As String: v = Filter(a, Null)', 'ERR:94'],
	['Join(Array(1,2), 3)', 'String|132'],
	['Join(Array(Null), CVErr(5))', 'ERR:13'],
	['Filter(Array(1,Empty,True), "")', 'String()|0..2:String|1;String|;String|True'],
	['Filter(Array("a",Null), "a", True, -1)', 'ERR:94'],
	['!Dim a(1 To 2) As String: a(1) = "a": a(2)="b": v = Join(a)', 'String|a b'],
	[
		'!Dim a(1 To 2) As String: a(1) = "a": a(2)="b": v = Filter(a, "")',
		'String()|0..1:String|a;String|b',
	],
] as const;

it.each(cases)('matches native Join and Filter array behavior: %s', async (code, expected) => {
	const body = code.startsWith('!') ? code.slice(1) : `v = ${code}`;
	const p = createInterpreter({
		modules: [
			{
				name: 'ArrayProbe',
				kind: 'standard',
				source: `Public Function Main() As Variant
    Dim v As Variant
    ${body}
    Main = v
End Function`,
			},
		],
	});
	try {
		expect(p.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
		const result = await p.run('Main');
		const value = result.value;
		const actual = value === undefined ? `ERR:${result.error?.number}` : repr(() => value);
		expect(actual).toBe(expected);
	} finally {
		p.dispose();
	}
});
