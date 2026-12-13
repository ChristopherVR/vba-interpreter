import { expect, it } from 'vitest';

import { createInterpreter } from '../index';
import { repr } from '../runtime/office-capture/probe';

// Authored probes captured using runtime/office-capture/capture-excel.ps1 on Excel 16.0.
const cases = [
	['Partition(Null, 0, 19, 10)', 'Null|'],
	['Partition(Empty, 0, 19, 10)', 'String| 0: 9'],
	['Partition(CVErr(5), 0, 19, 10)', 'ERR:13'],
	['Partition("bad", 0, 19, 10)', 'ERR:13'],
	['Partition(2147483648#, 0, 19, 10)', 'String|20:  '],
	['Partition(-2147483649#, 0, 19, 10)', 'String|  :-1'],
	['Partition(2147483647, 0, 19, 10)', 'String|20:  '],
	['Partition(0.5, 0, 19, 10)', 'String| 0: 9'],
	['Partition(-0.5, 0, 19, 10)', 'String| 0: 9'],
	['Partition(-1, 0, 19, 10)', 'String|  :-1'],
	['Partition(5, Null, 19, 10)', 'Null|'],
	['Partition(5, Empty, 19, 10)', 'String| 0: 9'],
	['Partition(5, CVErr(5), 19, 10)', 'ERR:13'],
	['Partition(5, "bad", 19, 10)', 'ERR:13'],
	['Partition(5, 2147483648#, 19, 10)', 'ERR:5'],
	['Partition(5, -2147483649#, 19, 10)', 'ERR:5'],
	['Partition(5, 2147483647, 19, 10)', 'ERR:5'],
	['Partition(5, 0.5, 19, 10)', 'String| 0: 9'],
	['Partition(5, -0.5, 19, 10)', 'String| 0: 9'],
	['Partition(5, -1, 19, 10)', 'ERR:5'],
	['Partition(5, 0, Null, 10)', 'Null|'],
	['Partition(5, 0, Empty, 10)', 'ERR:5'],
	['Partition(5, 0, CVErr(5), 10)', 'ERR:13'],
	['Partition(5, 0, "bad", 10)', 'ERR:13'],
	['Partition(5, 0, 2147483648#, 10)', 'String|         0:         9'],
	['Partition(5, 0, -2147483649#, 10)', 'ERR:5'],
	['Partition(5, 0, 2147483647, 10)', 'String|         0:         9'],
	['Partition(5, 0, 0.5, 10)', 'ERR:5'],
	['Partition(5, 0, -0.5, 10)', 'ERR:5'],
	['Partition(5, 0, -1, 10)', 'ERR:5'],
	['Partition(5, 0, 19, Null)', 'Null|'],
	['Partition(5, 0, 19, Empty)', 'ERR:5'],
	['Partition(5, 0, 19, CVErr(5))', 'ERR:13'],
	['Partition(5, 0, 19, "bad")', 'ERR:13'],
	['Partition(5, 0, 19, 2147483648#)', 'String| 0:19'],
	['Partition(5, 0, 19, -2147483649#)', 'ERR:5'],
	['Partition(5, 0, 19, 2147483647)', 'String| 0:19'],
	['Partition(5, 0, 19, 0.5)', 'ERR:5'],
	['Partition(5, 0, 19, -0.5)', 'ERR:5'],
	['Partition(5, 0, 19, -1)', 'ERR:5'],
	['Partition(CVErr(5), Null, 19, 10)', 'Null|'],
	['Partition(CVErr(5), 0, Null, 10)', 'Null|'],
	[
		'Partition(CDec("9007199254740993"), CDec("9007199254740991"), CDec("9007199254740995"), 2)',
		'String|9007199254740993:9007199254740994',
	],
	[
		'Partition(CDec("9007199254740992"), CDec("9007199254740991"), CDec("9007199254740995"), 2)',
		'String|9007199254740991:9007199254740992',
	],
	['Partition(2147483648#, 2147483647, 2147483650#, 2)', 'String|2147483647:2147483648'],
	['Partition(2147483651#, 2147483647, 2147483650#, 2)', 'String|2147483651:          '],
	['Partition(5, 0, 1e20, 10)', 'ERR:6'],
	['Partition("0E10", 0, 19, 10)', 'String| 0: 9'],
	['Partition("0E18",0,19,10)', 'String| 0: 9'],
	['Partition("0E19",0,19,10)', 'ERR:6'],
	['Partition("2.5", 0, 19, 1)', 'String| 2: 2'],
	['Partition("3.5", 0, 19, 1)', 'String| 4: 4'],
	['Partition(CCur(3.5), 0, 19, 1)', 'String| 4: 4'],
	['Partition(CDec(4.5), 0, 19, 1)', 'String| 4: 4'],
	[
		'Partition(CLngLng("9007199254740993"), CLngLng("9007199254740992"), CLngLng("9007199254740994"), 1)',
		'String|9007199254740993:9007199254740993',
	],
	[
		'Partition(CLngLng("9223372036854775807"),0,CLngLng("9223372036854775807"),1)',
		'String| 9223372036854775807: 9223372036854775807',
	],
	[
		'Partition(0,0,CLngLng("9223372036854775807"),1)',
		'String|                   0:                   0',
	],
	[
		'Partition(-1,0,CLngLng("9223372036854775807"),1)',
		'String|                    :                  -1',
	],
	[
		'Partition(CLngLng("9223372036854775807"), CLngLng("9223372036854775806"), CLngLng("9223372036854775807"), 3)',
		'String| 9223372036854775806:-9223372036854775808',
	],
	[
		'Partition(CLngLng("9223372036854775807"), CLngLng("9223372036854775806"), CLngLng("9223372036854775807"), CLngLng("9223372036854775807"))',
		'String| 9223372036854775806:                  -4',
	],
	[
		'Partition(CLngLng("9223372036854775807"),0,CLngLng("9223372036854775806"),CLngLng("9223372036854775807"))',
		'String|9223372036854775807:                   ',
	],
	[
		'Partition(CDec("9223372036854775807"),0,CLngLng("9223372036854775807"),1)',
		'String| 9223372036854775807: 9223372036854775807',
	],
	['Partition(CDec("9223372036854775806.4"),0,CLngLng("9223372036854775807"),1)', 'ERR:6'],
	['Partition(9223372036854774784#,0,19,1)', 'ERR:6'],
	['Partition("1E309", 0, 19, 10)', 'ERR:6'],
	['Partition("1E309", 0, Null, 10)', 'Null|'],
	['Partition(5, CVErr(5), "1E309", 10)', 'ERR:13'],
	['Partition(0,0,9,100)', 'String| 0: 9'],
	['Partition(8,0,9,8)', 'String| 8: 9'],
	['Partition(9,0,9,9)', 'String| 9: 9'],
	[
		'Partition(CDec("9007199254740991.4"), 0, CLngLng("9223372036854775807"), 1)',
		'String|    9007199254740992:    9007199254740992',
	],
	[
		'Partition(CDec("9007199254740993.1"), 0, CLngLng("9223372036854775807"), 1)',
		'String|    9007199254740994:    9007199254740994',
	],
	[
		'Partition("9223372036854775806.4", 0, CLngLng("9223372036854775807"), 1)',
		'String| 9223372036854775806: 9223372036854775806',
	],
	[
		'Partition(CDec("4611686018427387392.1"), 0, CLngLng("9223372036854775807"), 1)',
		'String| 4611686018427386880: 4611686018427386880',
	],
	['Partition(CSng(4611686018427387904#), 0, CLngLng("9223372036854775807"), 1)', 'ERR:6'],
	[
		'Partition(CSng(-4611686018427387904#), 0, CLngLng("9223372036854775807"), 1)',
		'String|                    :                  -1',
	],
	['Partition(4611686018427387392#, 0, 19, 10)', 'String|20:  '],
	['Partition(4611686018427387904#, 0, 19, 10)', 'ERR:6'],
	['Partition(-4611686018427387392#, 0, 19, 10)', 'String|  :-1'],
	['Partition(-4611686018427387904#, 0, 19, 10)', 'String|  :-1'],
	['Partition(-4611686018427388928#, 0, CLngLng("9223372036854775807"), 1)', 'ERR:6'],
	[
		'Partition(CDec("-9223372036854775808.0"), 0, CLngLng("9223372036854775807"), 1)',
		'String|                    :                  -1',
	],
	['Partition(CDec("-9007199254740993.1"), 0, 19, 10)', 'String|  :-1'],
] as const;

it.each(cases)('matches native Partition behavior: %s', async (expr, expected) => {
	const p = createInterpreter({
		modules: [
			{
				name: 'Probe',
				kind: 'standard',
				source: `Public Function Main() As Variant
    Main = ${expr}
End Function`,
			},
		],
	});
	try {
		expect(p.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
		const result = await p.run('Main');
		const value = result.value;
		expect(value === undefined ? `ERR:${result.error?.number}` : repr(() => value)).toBe(expected);
	} finally {
		p.dispose();
	}
});
