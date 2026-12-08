import { VbaArray } from '../../array';
import { strConv } from '../../strings-conv';
import { NULL, VT, vArr, vInt, vStr } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

const text = vStr('Abc');
const twoDimensionalBytes = vArr(
	new VbaArray(VT.Byte, [
		{ lo: 0, hi: 1 },
		{ lo: 0, hi: 1 },
	]),
);
const integers = vArr(new VbaArray(VT.Integer, [{ lo: 0, hi: 1 }]));

export const probes: readonly Probe[] = [
	...(
		[0, 1, 2, 3, 4, 65, 66, 67, 129, 130, 131, 192, 256, 257, 512, 513, 768, 1024, -1] as const
	).map((mode): Probe => ({
		id: `text.mode.${mode}`,
		vba: `StrConv("Abc", ${mode})`,
		run: () => strConv(text, vInt(mode), env),
	})),
	{ id: 'null.valid', vba: 'StrConv(Null, 1)', run: () => strConv(NULL, vInt(1), env) },
	{ id: 'null.invalid-mode', vba: 'StrConv(Null, 256)', run: () => strConv(NULL, vInt(256), env) },
	{ id: 'null.null-mode', vba: 'StrConv(Null, Null)', run: () => strConv(NULL, NULL, env) },
	{ id: 'null.text-mode', vba: 'StrConv(Null, "bad")', run: () => strConv(NULL, vStr('bad'), env) },
	{
		id: 'empty.invalid-mode',
		vba: 'StrConv("", 256)',
		run: () => strConv(vStr(''), vInt(256), env),
	},
	...([0, 1, 65, 128] as const).map((mode): Probe => ({
		id: `byte-multidimensional.mode.${mode}`,
		vba: `!Dim b(0 To 1, 0 To 1) As Byte: v = StrConv(b, ${mode})`,
		run: () => strConv(twoDimensionalBytes, vInt(mode), env),
	})),
	{
		id: 'integer-array.invalid-mode',
		vba: '!Dim b(0 To 1) As Integer: v = StrConv(b, 65)',
		run: () => strConv(integers, vInt(65), env),
	},
	{
		id: 'integer-array.null-mode',
		vba: '!Dim b(0 To 1) As Integer: v = StrConv(b, Null)',
		run: () => strConv(integers, NULL, env),
	},
];
