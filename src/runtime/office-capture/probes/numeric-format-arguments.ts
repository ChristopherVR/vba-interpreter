import { arrayOf } from '../../array-build';
import { formatCurrency, formatNumber, formatPercent } from '../../format-fn';
import { EMPTY, NOTHING, NULL, vArr, vDbl, vErr, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Arg = readonly [source: string, value: Value];
type Case = readonly [
	id: string,
	value: Arg,
	digits: Arg,
	leading?: Arg | undefined,
	parens?: Arg | undefined,
	group?: Arg,
];

const n = (value: number): Arg =>
	Number.isInteger(value) && value >= -2147483648 && value <= 2147483647
		? [String(value), vLng(value)]
		: [String(value), vDbl(value)];
const nil: Arg = ['Null', NULL];
const err: Arg = ['CVErr(13)', vErr(13)];
const empty: Arg = ['Empty', EMPTY];
const bad: Arg = ['"bad"', vStr('bad')];
const nothing: Arg = ['Nothing', NOTHING];
const array: Arg = ['Array(1)', vArr(arrayOf([vLng(1)]))];
const val = n(-12.375);
const over: Arg = ['2147483648#', vDbl(2147483648)];

const cases: readonly Case[] = [
	['null.valid', nil, n(2)],
	['empty.valid', empty, n(-1)],
	['null.bad.digits', nil, bad],
	['empty.error.digits', empty, err],
	['empty.null.digits', empty, nil],
	['null.invalid.digits', nil, n(-2)],
	['empty.overflow.digits', empty, over],
	['error.null.digits', err, nil],
	['error.invalid.digits', err, n(-2)],
	['error.overflow.digits', err, over],
	['error.valid', err, n(2)],
	['bad.invalid.digits', bad, n(-2)],
	['bad.valid', bad, n(2)],
	['array.invalid.option', array, n(2), n(1)],
	['array.valid', array, n(2)],
	['nothing.valid', nothing, n(2)],
	['nothing.invalid', nothing, n(2), n(3)],
	['nothing.bad', nothing, n(2), bad],
	['leading.one', val, n(2), n(1)],
	['parens.one', val, n(2), undefined, n(1)],
	['group.one', val, n(2), undefined, undefined, n(1)],
	['leading.long', val, n(2), n(32768)],
	['leading.overflow', val, n(2), over],
	['parens.long', val, n(2), undefined, n(-32769)],
	['group.long', val, n(2), undefined, undefined, n(2147483647)],
	['leading.round.valid', n(-0.004), n(2), n(0.5)],
	['leading.round.invalid', n(-0.004), n(2), n(0.51)],
	['parens.round.valid', val, n(2), undefined, n(-1.5)],
	['group.round.valid', val, n(2), undefined, undefined, n(-2.5)],
	['group.round.invalid', val, n(2), undefined, undefined, n(-2.6)],
	['all.false', val, n(0), n(0), n(0), n(0)],
	['all.true', val, n(0), n(-1), n(-1), n(-1)],
	['all.default', val, n(-1), n(-2), n(-2), n(-2)],
	['null.leading.null', nil, n(2), nil],
	['null.parens.null', nil, n(2), undefined, nil],
	['null.group.null', nil, n(2), undefined, undefined, nil],
	['precedence.digits.leading', val, nil, bad],
	['precedence.leading.digits', val, bad, nil],
	['precedence.leading.parens', val, n(2), bad, nil],
	['precedence.parens.leading', val, n(2), nil, bad],
	['precedence.parens.group', val, n(2), undefined, err, nil],
	['precedence.group.parens', val, n(2), undefined, nil, err],
	['precedence.range.after.coercion', val, n(-2), n(1), n(1), err],
	['precedence.overflow.after.mode', val, over, n(0), n(0), n(1)],
	['precedence.invalid.after.null', val, nil, n(1)],
	['precedence.limit.after.null', val, n(257), nil],
	['precedence.limit.after.error', val, n(257), bad],
	['digits.257.valid', val, n(257)],
];

export const probes: readonly Probe[] = (
	[
		['FormatNumber', formatNumber],
		['FormatPercent', formatPercent],
		['FormatCurrency', formatCurrency],
	] as const
).flatMap(([name, fn]) =>
	cases.map(([id, expr, digits, leading, parens, group]) => {
		const tail = [digits, leading, parens, group];
		while (tail.at(-1) === undefined && tail.length > 0) tail.pop();
		return {
			id: `${name}.${id}`,
			vba: `${name}(${[expr, ...tail].map((arg) => arg?.[0] ?? '').join(', ')})`,
			run: () => fn(expr[1], digits?.[1], leading?.[1], parens?.[1], group?.[1], env),
		};
	}),
);
