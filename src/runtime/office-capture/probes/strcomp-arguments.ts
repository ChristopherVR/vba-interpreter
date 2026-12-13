import { arrayOf } from '../../array-build';
import { strComp } from '../../strings-search';
import { EMPTY, NOTHING, NULL, vArr, vDbl, vErr, vInt, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type Arg = readonly [source: string, value: Value];
const nil: Arg = ['Null', NULL];
const err: Arg = ['CVErr(5)', vErr(5)];
const empty: Arg = ['Empty', EMPTY];
const noObject: Arg = ['Nothing', NOTHING];
const array: Arg = ['Array(1)', vArr(arrayOf([vInt(1)]))];
const blank: Arg = ['""', vStr('')];
const nullChar: Arg = ['vbNullChar', vStr('\0')];
const word: Arg = ['"abc"', vStr('abc')];
const upper: Arg = ['"ABC"', vStr('ABC')];
const n = (value: number): Arg => [String(value), vLng(value)];
type Pair = readonly [id: string, left: Arg, right: Arg];

const baseModes = [
	undefined,
	n(0),
	n(1),
	n(2),
	n(-1),
	n(-2),
	nil,
	err,
	['"bad"', vStr('bad')],
	['1.5', vDbl(1.5)],
	['2147483648#', vDbl(2147483648)],
] satisfies readonly (Arg | undefined)[];

function cases(pairs: readonly Pair[], modes: readonly (Arg | undefined)[]): Probe[] {
	return pairs.flatMap(([id, left, right]) =>
		modes.map((mode, i) => ({
			id: `${id}.${i}`,
			vba: `StrComp(${left[0]}, ${right[0]}${mode ? `, ${mode[0]}` : ''})`,
			run: () => strComp(left[1], right[1], mode?.[1], 0, env),
		})),
	);
}

export const probes: readonly Probe[] = [
	...cases(
		[
			['plain', word, upper],
			['blank.left', blank, word],
			['blank.right', word, blank],
			['both.blank', empty, blank],
			['null.left', nil, word],
			['null.right', word, nil],
			['error.left', err, word],
			['error.right', word, err],
			['null.error', nil, err],
			['error.null', err, nil],
			['error.nothing', err, noObject],
			['nothing.error', noObject, err],
			['array.nothing', array, noObject],
			['nothing.array', noObject, array],
		],
		baseModes,
	),
	// Empty comparisons do not require collation, even if the number is an unsupported LCID.
	...cases(
		[
			['lcid.empty', blank, word],
			['lcid.both.empty', empty, blank],
			['empty.nul.code.unit', blank, nullChar],
			['nul.code.unit.empty', nullChar, blank],
		],
		[n(1), n(3), n(1033), n(1043), n(2147483647)],
	),
	{
		id: 'module.mode.omitted',
		vba: 'StrComp("abc", "ABC")',
		text: true,
		run: () => strComp(word[1], upper[1], undefined, 1, env),
	},
	{
		id: 'module.mode.explicit.minus.one',
		vba: 'StrComp("abc", "ABC", -1)',
		text: true,
		run: () => strComp(word[1], upper[1], n(-1)[1], 1, env),
	},
];
