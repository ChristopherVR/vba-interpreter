import { fv, ipmt, nper, pmt, ppmt, pv } from '../../financial';
import { rate } from '../../financial-iter';
import { round } from '../../math';
import { EMPTY, FALSE, NULL, TRUE, VT, vDbl, vErr, vInt, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Due = readonly [id: string, code: string, value: Value | undefined];
const n = vDbl;
const cases: readonly Due[] = [
	['omitted', '', undefined],
	['empty', 'Empty', EMPTY],
	['null', 'Null', NULL],
	['error', 'CVErr(5)', vErr(5)],
	['bad.text', '"bad"', vStr('bad')],
	['half.text', '"0.5"', vStr('0.5')],
	['overflow.text', '"32768"', vStr('32768')],
	['true', 'True', TRUE],
	['false', 'False', FALSE],
	...[
		-32769, -32768.5, -32768, -2.5, -0.500001, -0.5, -0.499999, 0, 0.499999, 0.5, 0.500001, 2.5,
		32767, 32767.49999, 32767.5, 32768, 65536, 1e20,
	].map((value): Due => [String(value), String(value), n(value)]),
];

const methods = [
	[
		'FV',
		'0.05, 12, -50, 10',
		(due: Value | undefined) => fv(n(0.05), n(12), n(-50), n(10), due, env),
	],
	[
		'PV',
		'0.05, 12, -50, 10',
		(due: Value | undefined) => pv(n(0.05), n(12), n(-50), n(10), due, env),
	],
	[
		'Pmt',
		'0.05, 12, 200, 10',
		(due: Value | undefined) => pmt(n(0.05), n(12), n(200), n(10), due, env),
	],
	[
		'NPer',
		'0.05, -50, 200, 10',
		(due: Value | undefined) => nper(n(0.05), n(-50), n(200), n(10), due, env),
	],
	[
		'Rate',
		'12, -50, 500, 10',
		(due: Value | undefined) => rate(n(12), n(-50), n(500), n(10), due, undefined, env),
	],
	[
		'IPmt',
		'0.05, 3, 12, 200, 10',
		(due: Value | undefined) => ipmt(n(0.05), n(3), n(12), n(200), n(10), due, env),
	],
	[
		'PPmt',
		'0.05, 3, 12, 200, 10',
		(due: Value | undefined) => ppmt(n(0.05), n(3), n(12), n(200), n(10), due, env),
	],
] as const;

// Nine decimal places isolate the chosen payment timing from last-bit arithmetic differences.
export const probes: readonly Probe[] = methods.flatMap(([name, args, run]) =>
	cases.map(([id, code, due]) => ({
		id: `${name}.${id}`,
		vba: `Round(${name}(${args}${code !== '' ? `, ${code}` : ''}), 9) + 0`,
		run: () => {
			const value = round(run(due), vInt(9), env);
			return value.vt === VT.Double ? vDbl(value.v + 0) : value;
		},
	})),
);
