import { VbaArray } from '../../array';
import { toStr } from '../../coerce';
import { strConv } from '../../strings-conv';
import { VT, vArr, vByte, vInt, vLng } from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

function bytes(values: readonly number[], lower = 0) {
	const array = new VbaArray(
		VT.Byte,
		values.length ? [{ lo: lower, hi: lower + values.length - 1 }] : [],
	);
	array.data = values.map(vByte);
	return vArr(array);
}

export const probes: readonly Probe[] = [
	{
		id: 'trailing-nul',
		vba: '!Dim b(2 To 3) As Byte: b(2) = 65: v = Len(StrConv(b, vbUnicode))',
		run: () => vLng(toStr(strConv(bytes([65, 0], 2), vInt(64), env)).length),
	},
	{
		id: 'leading-and-trailing-nul',
		vba: '!Dim b(0 To 2) As Byte: b(1) = 65: v = Len(StrConv(b, vbUnicode)) * 100& + AscW(Mid$(StrConv(b, vbUnicode), 2, 1))',
		run: () => {
			const str = toStr(strConv(bytes([0, 65, 0]), vInt(64), env));
			return vLng(str.length * 100 + str.charCodeAt(1));
		},
	},
	{
		id: 'odd',
		vba: '!Dim b(2 To 4) As Byte: b(2) = 65: b(3) = 66: b(4) = 67: v = StrConv(b, vbUnicode)',
		run: () => strConv(bytes([65, 66, 67], 2), vInt(64), env),
	},
	{
		id: 'code-page',
		vba: '!Dim b(0 To 0) As Byte: b(0) = 128: v = AscW(StrConv(b, vbUnicode))',
		run: () => vInt(toStr(strConv(bytes([128]), vInt(64), env)).charCodeAt(0)),
	},
	{
		id: 'unallocated',
		vba: '!Dim b() As Byte: v = Len(StrConv(b, vbUnicode))',
		run: () => vLng(toStr(strConv(bytes([]), vInt(64), env)).length),
	},
	{
		id: 'multi',
		vba: '!Dim b(0 To 1, 0 To 1) As Byte: b(0, 0) = 65: b(1, 0) = 66: b(0, 1) = 67: b(1, 1) = 68: v = StrConv(b, vbUnicode)',
		run: () =>
			strConv(
				vArr(
					new VbaArray(VT.Byte, [
						{ lo: 0, hi: 1 },
						{ lo: 0, hi: 1 },
					]),
				),
				vInt(64),
				env,
			),
	},
	{
		id: 'upper',
		vba: '!Dim b(0 To 1) As Byte: b(0) = 97: b(1) = 98: v = StrConv(b, 65)',
		run: () => strConv(bytes([97, 98]), vInt(65), env),
	},
	{
		id: 'integer',
		vba: '!Dim b(0 To 1) As Integer: b(0) = 97: b(1) = 98: v = StrConv(b, vbUnicode)',
		run: () => strConv(vArr(new VbaArray(VT.Integer, [{ lo: 0, hi: 1 }])), vInt(64), env),
	},
];
