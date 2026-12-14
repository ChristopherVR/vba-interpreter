import { assignArray } from '../../array-build';
import { add, cat } from '../../arith';
import { letAs } from '../../coerce';
import { eq } from '../../compare';
import {
	asc,
	ascB,
	ascW,
	chrB,
	leftB,
	leftS,
	len,
	lenB,
	midB,
	midBAssign,
	midS,
	rightB,
	rightS,
} from '../../strings';
import { strConv } from '../../strings-conv';
import { inStrB, strComp } from '../../strings-search';
import { vArr, vInt, vLng, vStr, VT, type Value } from '../../value';
import { type Probe } from '../probe';

const byte = (x: number) => chrB(vInt(x));
const text = vStr('AB');
const pair = () => cat(byte(65), byte(66));
const odd = () => cat(text, byte(42));
const packed = () => strConv(vStr('ABC'), vInt(128));
const rows: [string, string, () => Value][] = [
	['len', 'Len(ChrB(65))', () => len(byte(65))],
	['lenb', 'LenB(ChrB(65))', () => lenB(byte(65))],
	['asc', 'Asc(ChrB(65))', () => asc(byte(65))],
	['ascw', 'AscW(ChrB(65))', () => ascW(byte(65))],
	['ascb', 'AscB(ChrB(65))', () => ascB(byte(65))],
	['nul', 'AscB(ChrB(0))', () => ascB(byte(0))],
	['high', 'AscB(ChrB(255))', () => ascB(byte(255))],
	['overflow', 'LenB(ChrB(256))', () => lenB(byte(256))],
	['negative', 'LenB(ChrB(-1))', () => lenB(byte(-1))],
	['pair', 'AscW(ChrB(65) & ChrB(66))', () => ascW(pair())],
	['plus', 'LenB(ChrB(65) + ChrB(66))', () => lenB(add(byte(65), byte(66)))],
	['different', 'ChrB(65) = ChrB(66)', () => eq(byte(65), byte(66))],
	['nonempty', 'ChrB(65) = ""', () => eq(byte(65), vStr(''))],
	['binary', 'StrComp(ChrB(65),ChrB(66),0)', () => strComp(byte(65), byte(66), vInt(0))],
	['prefix', 'StrComp(ChrB(65),"A",0)', () => strComp(byte(65), vStr('A'), vInt(0))],
	['low', 'StrComp(ChrB(66),ChrW(256),0)', () => strComp(byte(66), vStr('\u0100'), vInt(0))],
	['text', 'StrComp(ChrB(65),ChrB(66),1)', () => strComp(byte(65), byte(66), vInt(1))],
	['empty', 'StrComp(ChrB(0),"",0)', () => strComp(byte(0), vStr(''), vInt(0))],
	['left', 'LenB(LeftB("AB",3))', () => lenB(leftB(text, vInt(3)))],
	[
		'left.unit',
		'LenB(Left$("A" & ChrB(65),1))',
		() => lenB(leftS(cat(vStr('A'), byte(65)), vInt(1))),
	],
	[
		'left.long',
		'LenB(Left$("A" & ChrB(65),2))',
		() => lenB(leftS(cat(vStr('A'), byte(65)), vInt(2))),
	],
	['right', 'AscW(RightB("AB",3))', () => ascW(rightB(text, vInt(3)))],
	[
		'right.unit',
		'AscW(Right$("A" & ChrB(65),1))',
		() => ascW(rightS(cat(vStr('A'), byte(65)), vInt(1))),
	],
	['mid', 'AscB(MidB("AB",2,1))', () => ascB(midB(text, vInt(2), vInt(1)))],
	['mid.unit', 'LenB(Mid$("A" & ChrB(65),2))', () => lenB(midS(cat(vStr('A'), byte(65)), vInt(2)))],
	[
		'mid.assign',
		'!Dim s As String: s = "AB" & ChrB(42): MidB(s, 5) = ChrB(50): v = AscB(RightB(s,1))',
		() => ascB(rightB(midBAssign(odd(), vInt(5), undefined, byte(50)), vInt(1))),
	],
	[
		'mid.unaligned',
		'!Dim s As String: s = "AB": MidB(s, 2) = ChrB(66): v = AscW(s)',
		() => ascW(midBAssign(text, vInt(2), undefined, byte(66))),
	],
	['search.nul', 'InStrB("AB",ChrB(0))', () => inStrB(undefined, text, byte(0))],
	['search.offset', 'InStrB(2,"AB",ChrB(65))', () => inStrB(vInt(2), text, byte(65))],
	[
		'search.unaligned',
		'InStrB("AB",ChrB(0) & ChrB(66))',
		() => inStrB(undefined, text, cat(byte(0), byte(66))),
	],
	['search.match', 'InStrB(1,ChrB(65),ChrB(65))', () => inStrB(vInt(1), byte(65), byte(65))],
	['search.long', 'InStrB(1,ChrB(65),"A")', () => inStrB(vInt(1), byte(65), vStr('A'))],
	['pack', 'LenB(StrConv("ABC",vbFromUnicode))', () => lenB(packed())],
	['unpack', 'Len(StrConv("A",vbUnicode))', () => len(strConv(vStr('A'), vInt(64)))],
	[
		'unpack.nul',
		'Len(StrConv(ChrB(65) & ChrB(0),vbUnicode))',
		() => len(strConv(cat(byte(65), byte(0)), vInt(64))),
	],
	[
		'array',
		'!Dim b() As Byte: b = StrConv("ABC", vbFromUnicode): v = b',
		() => vArr(assignArray(VT.Byte, packed())),
	],
	[
		'string',
		'!Dim b(2) As Byte, s As String: b(2)=70: s=b: v = LenB(s)',
		() => lenB(letAs(VT.String, vArr(assignArray(VT.Byte, cat(vStr('\0'), byte(70)))))),
	],

	['mid.max', 'LenB(Mid$("AB",1,1073741823))', () => lenB(midS(text, vInt(1), vLng(1073741823)))],
	[
		'mid.overflow',
		'LenB(Mid$("AB",1,1073741824))',
		() => lenB(midS(text, vInt(1), vLng(1073741824))),
	],
	['mid.start-max', 'LenB(Mid$("AB",1073741824))', () => lenB(midS(text, vLng(1073741824)))],
	['mid.start-overflow', 'LenB(Mid$("AB",1073741825))', () => lenB(midS(text, vLng(1073741825)))],
	['left.overflow', 'LenB(Left$("AB",1073741824))', () => lenB(leftS(text, vLng(1073741824)))],
	['right.overflow', 'LenB(Right$("AB",1073741824))', () => lenB(rightS(text, vLng(1073741824)))],
	['mode-zero', 'AscW(StrConv(ChrB(65),0))', () => ascW(strConv(byte(65), vInt(0)))],
];
export const probes: readonly Probe[] = rows.map(([id, vba, run]) => ({ id, vba, run }));
