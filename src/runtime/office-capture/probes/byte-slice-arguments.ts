import { leftB, leftBS, midB, midBS, rightB, rightBS } from '../../strings';
import { EMPTY, NULL, vDbl, vErr, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Arg = readonly [vba: string, value: Value];
const nil: Arg = ['Null', NULL];
const empty: Arg = ['Empty', EMPTY];
const text: Arg = ['"abc"', vStr('abc')];
const blank: Arg = ['""', vStr('')];
const bad: Arg = ['"bad"', vStr('bad')];
const error: Arg = ['CVErr(5)', vErr(5)];
const overflow: Arg = ['2147483648#', vDbl(2147483648)];
const max: Arg = ['2147483647', vLng(2147483647)];
const n = (x: number): Arg => [String(x), Number.isInteger(x) ? vLng(x) : vDbl(x)];

// These cases do not assume an odd-length BSTR can be represented in the runtime.
// The huge size is clipped to the three-character input; it never allocates that size.
const common = [
	[nil, nil],
	[nil, n(-1)],
	[nil, overflow],
	[nil, bad],
	[error, nil],
	[error, overflow],
	[error, n(-1)],
	[blank, nil],
	[text, empty],
	[text, max],
	[text, n(-1)],
	[nil, error],
] as const;
const edges = [...common, [text, n(1.5)], [text, n(2.5)]] as const;
const middles = [
	...common,
	[nil, n(1), nil],
	[nil, n(1), n(-1)],
	[nil, n(1), overflow],
	[nil, n(1), bad],
	[nil, n(0), nil],
	[nil, nil, bad],
	[error, n(1), nil],
	[error, n(0), overflow],
	[text, n(0), overflow],
	[text, n(0), nil],
	[text, n(0), bad],
	[text, n(4), n(-1)],
	[text, n(999), error],
	[text, n(999), nil],
	[text, n(999), overflow],
	[text, n(999), n(-1)],
	[text, n(999), n(1)],
	[text, n(1), empty],
	[text, n(3), max],
] as const;

const edgeProbes = (name: string, fn: typeof leftB): Probe[] =>
	edges.map(([s, size], i) => ({
		id: `${name}.${i}`,
		vba: `${name}(${s[0]}, ${size[0]})`,
		run: () => fn(s[1], size[1], env),
	}));

const midProbes = (name: string, fn: typeof midB): Probe[] =>
	middles.map(([s, start, size], i) => ({
		id: `${name}.${i}`,
		vba: `${name}(${s[0]}, ${start[0]}${size ? `, ${size[0]}` : ''})`,
		run: () => fn(s[1], start[1], size?.[1], env),
	}));

export const probes: readonly Probe[] = [
	...edgeProbes('LeftB', leftB),
	...edgeProbes('LeftB$', leftBS),
	...edgeProbes('RightB', rightB),
	...edgeProbes('RightB$', rightBS),
	...midProbes('MidB', midB),
	...midProbes('MidB$', midBS),
];
