import { dateAdd, dateDiff, datePart } from '../../datetime-calc';
import { EMPTY, NULL, vDate, vDbl, vErr, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Arg = readonly [source: string, value: Value];
const nil: Arg = ['Null', NULL];
const empty: Arg = ['Empty', EMPTY];
const error: Arg = ['CVErr(5)', vErr(5)];
const explicitText: Arg = ['CStr(CVErr(5))', vStr('Error 5')];
const day: Arg = ['"d"', vStr('d')];
const week: Arg = ['"ww"', vStr('ww')];
const wrongPeriod: Arg = ['"not an interval"', vStr('not an interval')];
const leap: Arg = ['DateSerial(2024, 2, 29)', vDate(45351)];
const march: Arg = ['DateSerial(2024, 3, 1)', vDate(45352)];
const badDate: Arg = ['"not a date"', vStr('not a date')];
const over: Arg = ['2147483648#', vDbl(2147483648)];
const n = (value: number): Arg => [String(value), vLng(value)];
const intervals = [
	['error', error],
	['explicit', explicitText],
	['null', nil],
	['empty', empty],
	['invalid', wrongPeriod],
	['valid', day],
] as const;
const dates = [
	['leap', leap],
	['null', nil],
	['empty', empty],
	['bad', badDate],
	['error', error],
] as const;
const expr = (name: string, ...args: Arg[]): string =>
	`${name}(${args.map(([source]) => source).join(', ')})`;

export const probes: readonly Probe[] = [
	...intervals.flatMap(([name, interval]) =>
		dates.flatMap(([dateName, date]) => [
			{
				id: `add.${name}.${dateName}`,
				vba: expr('DateAdd', interval, n(1), date),
				run: () => dateAdd(interval[1], n(1)[1], date[1], env),
			},
			{
				id: `part.${name}.${dateName}`,
				vba: expr('DatePart', interval, date, n(9), n(6)),
				run: () => datePart(interval[1], date[1], n(9)[1], n(6)[1], env),
			},
			{
				id: `diff.left.${name}.${dateName}`,
				vba: expr('DateDiff', interval, date, march),
				run: () => dateDiff(interval[1], date[1], march[1], undefined, undefined, env),
			},
			{
				id: `diff.right.${name}.${dateName}`,
				vba: expr('DateDiff', interval, leap, date),
				run: () => dateDiff(interval[1], leap[1], date[1], undefined, undefined, env),
			},
		]),
	),
	{
		id: 'add.count.conversion.before.interval',
		vba: expr('DateAdd', error, nil, leap),
		run: () => dateAdd(error[1], nil[1], leap[1], env),
	},
	{
		id: 'add.interval.before.count.range',
		vba: expr('DateAdd', error, over, leap),
		run: () => dateAdd(error[1], over[1], leap[1], env),
	},
	{
		id: 'part.week.conversion.before.interval',
		vba: expr('DatePart', error, nil, n(2), nil),
		run: () => datePart(error[1], nil[1], n(2)[1], nil[1], env),
	},
	{
		id: 'diff.day.conversion.before.interval',
		vba: expr('DateDiff', error, leap, nil, nil, n(1)),
		run: () => dateDiff(error[1], leap[1], nil[1], nil[1], n(1)[1], env),
	},
	{
		id: 'diff.valid.week',
		vba: expr('DateDiff', week, leap, march, n(2), n(1)),
		run: () => dateDiff(week[1], leap[1], march[1], n(2)[1], n(1)[1], env),
	},
	{
		id: 'part.valid.week',
		vba: expr('DatePart', week, leap, n(2), n(1)),
		run: () => datePart(week[1], leap[1], n(2)[1], n(1)[1], env),
	},
];
