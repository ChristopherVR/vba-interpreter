import { qbColor, rgb } from '../../information';
import { EMPTY, FALSE, NULL, TRUE, vDbl, vErr, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Arg = readonly [id: string, source: string, value: Value];
type Rgb = [red: Arg, green: Arg, blue: Arg];

const num = (value: number, source = String(value)): Arg => [String(value), source, vDbl(value)];
const empty: Arg = ['empty', 'Empty', EMPTY];
const nil: Arg = ['null', 'Null', NULL];
const error: Arg = ['error', 'CVErr(5)', vErr(5)];
const bad: Arg = ['bad-text', '"bad"', vStr('bad')];
const negative = num(-1);
const over = num(32768);
const defaultRgb: Rgb = [num(1), num(2), num(3)];

const argumentsToTry: readonly Arg[] = [
	empty,
	nil,
	['true', 'True', TRUE],
	['false', 'False', FALSE],
	error,
	bad,
	['number-text', '"1"', vStr('1')],
	['saturating-text', '"255.5"', vStr('255.5')],
	['signed-hex-text', '"&HFFFF"', vStr('&HFFFF')],
	...[
		0, -0.5, -0.5000001, 0.5, 1.5, -1, 254.5, 255.5, 256, 32767.49, 32767.5, 32768, -32768,
		-32768.5, -32768.5000001, 2147483648, 1e30,
	].map((value) => num(value)),
];

function colour(id: string, args: Rgb): Probe {
	return {
		id,
		vba: `RGB(${args.map((arg) => arg[1]).join(', ')})`,
		run: () => rgb(args[0][2], args[1][2], args[2][2], env),
	};
}

function replace(rgb: Rgb, slot: 0 | 1 | 2, value: Arg): Rgb {
	const out: Rgb = [...rgb];
	out[slot] = value;
	return out;
}

const channels = ['red', 'green', 'blue'] as const;
// Error pairs identify each channel's conversion order and the point at which negative values
// are validated. A single channel alone cannot distinguish either of these.
const pairs: readonly (readonly [Arg, Arg])[] = [
	[nil, error],
	[error, nil],
	[negative, nil],
	[nil, negative],
	[negative, over],
	[over, negative],
	[error, negative],
	[negative, error],
];

export const probes: readonly Probe[] = [
	colour('unsigned-rounded-zero', [num(-0.5), num(-0.5), num(-0.5)]),
	...([0, 1, 2] as const).flatMap((position) =>
		argumentsToTry.map((arg) =>
			colour(`${channels[position]}.${arg[0]}`, replace(defaultRgb, position, arg)),
		),
	),
	...(
		[
			[0, 1],
			[0, 2],
			[1, 2],
		] as const
	).flatMap(([first, last]) =>
		pairs.map(([a, b]) =>
			colour(
				`${channels[first]}.${a[0]}.${channels[last]}.${b[0]}`,
				replace(replace(defaultRgb, first, a), last, b),
			),
		),
	),
	...Array.from({ length: 16 }, (_unused, index): Probe => ({
		id: `palette.${index}`,
		vba: `QBColor(${index})`,
		run: () => qbColor(vDbl(index), env),
	})),
	...argumentsToTry.map(([id, source, value]): Probe => ({
		id: `palette.arg.${id}`,
		vba: `QBColor(${source})`,
		run: () => qbColor(value, env),
	})),
];
