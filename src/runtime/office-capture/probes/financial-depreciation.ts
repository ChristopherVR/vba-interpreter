import { ddb, sln, syd } from '../../financial';
import { round } from '../../math';
import { EMPTY, NULL, TRUE, VT, vDbl, vErr, vInt, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Argument = readonly [source: string, value: Value];
const number = (value: number): Argument => [String(value), vDbl(value)];
const nullArg: Argument = ['Null', NULL];
const errorArg: Argument = ['CVErr(5)', vErr(5)];
const unusual: readonly Argument[] = [
	nullArg,
	errorArg,
	['"bad"', vStr('bad')],
	['Empty', EMPTY],
	['True', TRUE],
	['"2"', vStr('2')],
];

type Depreciation = (
	cost: Value,
	salvage: Value,
	life: Value,
	period: Value,
	factor?: Value,
) => Value;
const ddbRun: Depreciation = (cost, salvage, life, period, factor) =>
	ddb(cost, salvage, life, period, factor, env);
const methods: readonly (readonly [string, readonly number[], Depreciation])[] = [
	['SLN', [1000, 100, 5], (cost, salvage, life) => sln(cost, salvage, life, env)],
	[
		'SYD',
		[1000, 100, 5, 2],
		(cost, salvage, life, period) => syd(cost, salvage, life, period, env),
	],
	['DDB', [1000, 100, 5, 2, 2], ddbRun],
];

function probe(name: string, id: string, args: readonly Argument[], run: Depreciation): Probe {
	const [cost, salvage, life, period, factor] = args;
	if (!cost || !salvage || !life || (!period && name !== 'SLN')) {
		throw new Error(`Missing required test argument: ${id}`);
	}
	return {
		id,
		vba: `Round(${name}(${args.map(([source]) => source).join(', ')}), 9) + 0`,
		run: () => {
			const result = round(
				run(cost[1], salvage[1], life[1], period?.[1] ?? EMPTY, factor?.[1]),
				vInt(9),
				env,
			);
			return result.vt === VT.Double ? vDbl(result.v + 0) : result;
		},
	};
}

// Pairing error 94 with error 13 tells which argument was converted first. A numeric zero
// instead establishes whether argument validation ran before all conversions completed.
function coercionProbes(name: string, defaults: readonly number[], run: Depreciation): Probe[] {
	const out: Probe[] = [];
	const args = defaults.map(number);
	for (let pos = 0; pos < args.length; pos++) {
		for (const arg of unusual) {
			const input = args.slice();
			input[pos] = arg;
			out.push(probe(name, `${name}.single.${pos}.${arg[0]}`, input, run));
		}
		for (let other = pos + 1; other < args.length; other++) {
			for (const [first, last] of [
				[nullArg, errorArg],
				[errorArg, nullArg],
			] as const) {
				const input = args.slice();
				input[pos] = first;
				input[other] = last;
				out.push(probe(name, `${name}.pair.${pos}.${other}.${first[0]}`, input, run));
			}
		}
		if (pos < 2) continue;
		for (let other = 0; other < args.length; other++) {
			if (pos === other) continue;
			const input = args.slice();
			input[pos] = number(0);
			input[other] = nullArg;
			out.push(probe(name, `${name}.early.${pos}.${other}`, input, run));
		}
	}
	return out;
}

// Normalize the final Double to nine decimal places so the matrix measures period handling,
// salvage caps and errors rather than floating-point formatting differences.
const periodCases = [
	[1000, 100, 5, 2],
	[1000, 1500, 5, 2],
	[-1000, 100, 5, 2],
	[1000, -100, 5, 2],
	[1000, 100, 1, 2],
	[1000, 1400, 1, 2],
	[1000, 100, 0.5, 2],
	[1000, 1400, 0.5, 2],
	[1000, 100, 2, 2],
	[-1000, -1200, 5, 2],
	[1000, 100, 5, 0.25],
	[1000, 100, 5, 5],
	[1000, 100, 5, 6],
] as const;
const periods = [0.1, 0.5, 0.99999, 1, 1.01, 1.5, 2, 2.5, 4.5, 5] as const;
const specialCases = [
	[0, 100, 5, 0.5, 6],
	[0, 100, 5, 1.01, 6],
	[1000, 100, 5, 3, 6],
	[1000, 100, 5, 3, 10],
	[1000, 100, 5, 3, 15],
	[1000, 100, 5, 4, 15],
	[1000, 1400, 5, 3, 15],
	[1000, 100, 5, 0.5],
	[1000, 0.5, 0.5, 0.001, 0.125],
	[1000, 100, 1.99999999, 1.5, 0.25],
	[1000, 100, 2, 1, 0.25],
	[1000, 100, 2, 1.000001, 0.25],
	[1000, 100, 2, 1.000001, 6],
	[1000, 100, 2.00000001, 1, 0.25],
	[1000, 1400, 2, 1, 0.25],
] as const;
const ddbProbe = (inputs: readonly number[]): Probe =>
	probe('DDB', `ddb.${inputs.join(',')}`, inputs.map(number), ddbRun);

export const probes: readonly Probe[] = [
	...methods.flatMap(([name, defaults, run]) => coercionProbes(name, defaults, run)),
	...periodCases.flatMap(([cost, salvage, life, factor]) =>
		periods.map((period) => ddbProbe([cost, salvage, life, period, factor])),
	),
	...specialCases.map(ddbProbe),
];
