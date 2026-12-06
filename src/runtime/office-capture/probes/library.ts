// Strings, conversions, interaction helpers and Collection.
import { collectionObject } from '../../collection';
import {
	cBool,
	cDbl,
	cInt,
	cLng,
	cStr,
	cVErr,
	error,
	hex,
	hexS,
	oct,
	str,
	val,
} from '../../conversion';
import { choose, iif, partition, switchOf } from '../../interaction';
import { isNumeric, typeName, varType } from '../../information';
import { arrayOf } from '../../array';
import {
	asc,
	ascW,
	chr,
	chrW,
	lCase,
	left,
	leftS,
	len,
	lTrim,
	mid,
	midAssign,
	right,
	space,
	string,
	strReverse,
	trim,
	uCase,
} from '../../strings';
import { filter, inStr, inStrRev, join, replace, split, strComp } from '../../strings-search';
import { strConv } from '../../strings-conv';
import {
	EMPTY,
	FALSE,
	MISSING,
	NULL,
	TRUE,
	vArr,
	vByte,
	vCur,
	vDate,
	vDbl,
	vInt,
	vLLng,
	vLng,
	vSng,
	vStr,
	type Value,
} from '../../value';
import { DEFAULT_ENV } from '../../session';
import { CAPTURE_LOCALE as L, type Probe } from '../probe';

const E = { ...DEFAULT_ENV, locale: L };
const p = (id: string, vba: string, run: () => Value, text = false): Probe => ({
	id,
	vba,
	run,
	...(text ? { text } : {}),
});
const s = vStr;
const i = vInt;
const join2 = (v: Value): Value => join(v, s('|'), E);

function coll(...ops: ((c: ReturnType<typeof collectionObject>) => unknown)[]): Value {
	const c = collectionObject();
	let last: unknown;
	for (const op of ops) last = op(c);
	return last as Value;
}

export const probes: readonly Probe[] = [
	// Len, Left, Right, Mid
	p('len.str', 'Len("hello")', () => len(s('hello'), E)),
	p('len.null', 'Len(Null)', () => len(NULL, E)),
	p('len.num', '!Dim x As Variant: x = 123.5: v = Len(x)', () => len(vDbl(123.5), E)),
	p('len.empty', '!Dim x As Variant: v = Len(x)', () => len(EMPTY, E)),
	p('left.basic', 'Left("hello", 2)', () => left(s('hello'), i(2), E)),
	p('left.over', 'Left("hello", 20)', () => left(s('hello'), i(20), E)),
	p('left.neg', 'Left("hello", -1)', () => left(s('hello'), i(-1), E)),
	p('left.null', 'Left(Null, 2)', () => left(NULL, i(2), E)),
	p('leftS.null', 'Left$(Null, 2)', () => leftS(NULL, i(2), E)),
	p('left.dbl.count', 'Left("hello", 2.5)', () => left(s('hello'), vDbl(2.5), E)),
	p('right.basic', 'Right("hello", 3)', () => right(s('hello'), i(3), E)),
	p('right.zero', 'Right("hello", 0)', () => right(s('hello'), i(0), E)),
	p('mid.basic', 'Mid("hello", 2, 3)', () => mid(s('hello'), i(2), i(3), E)),
	p('mid.rest', 'Mid("hello", 2)', () => mid(s('hello'), i(2), undefined, E)),
	p('mid.past', 'Mid("hello", 9)', () => mid(s('hello'), i(9), undefined, E)),
	p('mid.zero', 'Mid("hello", 0)', () => mid(s('hello'), i(0), undefined, E)),
	p('mid.neglen', 'Mid("hello", 1, -1)', () => mid(s('hello'), i(1), i(-1), E)),
	p('mid.num', 'Mid(12345, 2, 2)', () => mid(i(12_345), i(2), i(2), E)),
	p('midstmt.basic', '!Dim t As String: t = "abcdef": Mid(t, 2, 3) = "XYZW": v = t', () =>
		midAssign(s('abcdef'), i(2), i(3), s('XYZW'), E),
	),
	p('midstmt.long', '!Dim t As String: t = "abcdef": Mid(t, 5) = "XYZW": v = t', () =>
		midAssign(s('abcdef'), i(5), undefined, s('XYZW'), E),
	),
	p('midstmt.short', '!Dim t As String: t = "abcdef": Mid(t, 2, 4) = "X": v = t', () =>
		midAssign(s('abcdef'), i(2), i(4), s('X'), E),
	),
	p('midstmt.past', '!Dim t As String: t = "abc": Mid(t, 5) = "X": v = t', () =>
		midAssign(s('abc'), i(5), undefined, s('X'), E),
	),
	// Case, trim, space, string
	p('ucase', 'UCase("aBc1")', () => uCase(s('aBc1'), E)),
	p('lcase.null', 'LCase(Null)', () => lCase(NULL, E)),
	p('ucase.num', 'UCase(1.5)', () => uCase(vDbl(1.5), E)),
	p('trim.spaces', 'Trim("  a b  ")', () => trim(s('  a b  '), E)),
	p('trim.tab', 'Trim(vbTab & "a" & vbTab)', () => trim(s('\ta\t'), E)),
	p('ltrim', 'LTrim("  a  ")', () => lTrim(s('  a  '), E)),
	p('space', 'Space(3)', () => space(i(3), E)),
	p('space.neg', 'Space(-1)', () => space(i(-1), E)),
	p('string.char', 'String(3, "xy")', () => string(i(3), s('xy'), E)),
	p('string.code', 'String(3, 65)', () => string(i(3), i(65), E)),
	p('string.code.big', 'String(3, 321)', () => string(i(3), i(321), E)),
	p('string.null', 'String(3, Null)', () => string(i(3), NULL, E)),
	p('string.empty.char', 'String(3, "")', () => string(i(3), s(''), E)),
	p('strreverse', 'StrReverse("abc")', () => strReverse(s('abc'), E)),
	// Character codes
	p('asc.a', 'Asc("A")', () => asc(s('A'), E)),
	p('asc.euro', 'Asc(ChrW(8364))', () => asc(s('€'), E)),
	p('asc.cjk', 'Asc(ChrW(20013))', () => asc(s('中'), E)),
	p('asc.empty', 'Asc("")', () => asc(s(''), E)),
	p('ascw.high', 'AscW(ChrW(65535))', () => ascW(s('￿'), E)),
	p('chr.128', 'AscW(Chr(128))', () => ascW(chr(i(128), E), E)),
	p('chr.256', 'Chr(256)', () => chr(i(256), E)),
	p('chr.neg', 'Chr(-1)', () => chr(i(-1), E)),
	p('chrw.neg', 'AscW(ChrW(-1))', () => ascW(chrW(i(-1), E), E)),
	p('chrw.big', 'ChrW(65536)', () => chrW(vLng(65_536), E)),
	// InStr, InStrRev, StrComp, Replace
	p('instr.basic', 'InStr("hello", "l")', () =>
		inStr(undefined, s('hello'), s('l'), undefined, false, E),
	),
	p('instr.start', 'InStr(4, "hello", "l")', () =>
		inStr(i(4), s('hello'), s('l'), undefined, false, E),
	),
	p('instr.none', 'InStr("hello", "z")', () =>
		inStr(undefined, s('hello'), s('z'), undefined, false, E),
	),
	p('instr.emptyfind', 'InStr(3, "hello", "")', () =>
		inStr(i(3), s('hello'), s(''), undefined, false, E),
	),
	p('instr.emptyfind.past', 'InStr(6, "hello", "")', () =>
		inStr(i(6), s('hello'), s(''), undefined, false, E),
	),
	p('instr.emptyfind.far', 'InStr(9, "hello", "")', () =>
		inStr(i(9), s('hello'), s(''), undefined, false, E),
	),
	p('instr.emptyboth', 'InStr("", "")', () => inStr(undefined, s(''), s(''), undefined, false, E)),
	p('instr.case', 'InStr("Hello", "h")', () =>
		inStr(undefined, s('Hello'), s('h'), undefined, false, E),
	),
	p('instr.text', 'InStr(1, "Hello", "h", vbTextCompare)', () =>
		inStr(i(1), s('Hello'), s('h'), i(1), false, E),
	),
	p(
		'instr.option.text',
		'InStr("Hello", "h")',
		() => inStr(undefined, s('Hello'), s('h'), undefined, true, E),
		true,
	),
	p('instr.null', 'InStr("abc", Null)', () =>
		inStr(undefined, s('abc'), NULL, undefined, false, E),
	),
	p('instr.zero', 'InStr(0, "abc", "a")', () => inStr(i(0), s('abc'), s('a'), undefined, false, E)),
	p('instr.type', 'TypeName(InStr("abc", "b"))', () =>
		typeName(inStr(undefined, s('abc'), s('b'), undefined, false, E)),
	),
	p('instrrev.basic', 'InStrRev("hello", "l")', () =>
		inStrRev(s('hello'), s('l'), undefined, undefined, false, E),
	),
	p('instrrev.start', 'InStrRev("hello", "l", 3)', () =>
		inStrRev(s('hello'), s('l'), i(3), undefined, false, E),
	),
	p('instrrev.past', 'InStrRev("hello", "l", 9)', () =>
		inStrRev(s('hello'), s('l'), i(9), undefined, false, E),
	),
	p('instrrev.empty', 'InStrRev("hello", "")', () =>
		inStrRev(s('hello'), s(''), undefined, undefined, false, E),
	),
	p('instrrev.zero', 'InStrRev("hello", "l", 0)', () =>
		inStrRev(s('hello'), s('l'), i(0), undefined, false, E),
	),
	p('instrrev.long', 'InStrRev("hello", "llo", 4)', () =>
		inStrRev(s('hello'), s('llo'), i(4), undefined, false, E),
	),
	p('strcomp.bin', 'StrComp("a", "B")', () => strComp(s('a'), s('B'), undefined, false, E)),
	p('strcomp.text', 'StrComp("a", "B", vbTextCompare)', () =>
		strComp(s('a'), s('B'), i(1), false, E),
	),
	p('strcomp.eq', 'StrComp("abc", "ABC", 1)', () => strComp(s('abc'), s('ABC'), i(1), false, E)),
	p('strcomp.null', 'StrComp("a", Null)', () => strComp(s('a'), NULL, undefined, false, E)),
	p('strcomp.db', 'StrComp("a", "b", 2)', () => strComp(s('a'), s('b'), i(2), false, E)),
	p('replace.basic', 'Replace("a-b-c", "-", "+")', () =>
		replace(s('a-b-c'), s('-'), s('+'), undefined, undefined, undefined, false, E),
	),
	p('replace.start', 'Replace("a-b-c", "-", "+", 3)', () =>
		replace(s('a-b-c'), s('-'), s('+'), i(3), undefined, undefined, false, E),
	),
	p('replace.count', 'Replace("a-b-c", "-", "+", 1, 1)', () =>
		replace(s('a-b-c'), s('-'), s('+'), i(1), i(1), undefined, false, E),
	),
	p('replace.text', 'Replace("aXbxc", "x", "_", , , vbTextCompare)', () =>
		replace(s('aXbxc'), s('x'), s('_'), undefined, undefined, i(1), false, E),
	),
	p('replace.emptyfind', 'Replace("abc", "", "x")', () =>
		replace(s('abc'), s(''), s('x'), undefined, undefined, undefined, false, E),
	),
	p('replace.null', 'Replace(Null, "a", "b")', () =>
		replace(NULL, s('a'), s('b'), undefined, undefined, undefined, false, E),
	),
	p('replace.pastend', 'Replace("abc", "a", "b", 5)', () =>
		replace(s('abc'), s('a'), s('b'), i(5), undefined, undefined, false, E),
	),
	p('replace.overlap', 'Replace("aaaa", "aa", "b")', () =>
		replace(s('aaaa'), s('aa'), s('b'), undefined, undefined, undefined, false, E),
	),
	// Split, Join, Filter
	p('split.basic', 'Split("a,b,,c", ",")', () =>
		split(s('a,b,,c'), s(','), undefined, undefined, false, E),
	),
	p('split.space', 'Split("a b")', () =>
		split(s('a b'), undefined, undefined, undefined, false, E),
	),
	p('split.limit', 'Split("a,b,c", ",", 2)', () =>
		split(s('a,b,c'), s(','), i(2), undefined, false, E),
	),
	p('split.empty', 'UBound(Split(""))', () => {
		const a = split(s(''), undefined, undefined, undefined, false, E);
		return vLng(a.vt === 8192 ? a.v.ubound(1) : 99);
	}),
	p('split.nodelim', 'Split("abc", "")', () =>
		split(s('abc'), s(''), undefined, undefined, false, E),
	),
	p('split.text', 'Split("aXbxc", "x", , vbTextCompare)', () =>
		split(s('aXbxc'), s('x'), undefined, i(1), false, E),
	),
	p('split.null', 'Split(Null)', () => split(NULL, undefined, undefined, undefined, false, E)),
	p('split.limit0', 'UBound(Split("a,b", ",", 0))', () => {
		const a = split(s('a,b'), s(','), i(0), undefined, false, E);
		return vLng(a.vt === 8192 ? a.v.ubound(1) : 99);
	}),
	p('join.basic', 'Join(Array("a", 1, True), "|")', () =>
		join2(vArr(arrayOf([s('a'), i(1), TRUE]))),
	),
	p('join.default', 'Join(Array("a", "b"))', () =>
		join(vArr(arrayOf([s('a'), s('b')])), undefined, E),
	),
	p('join.null', 'Join(Array("a", Null), "|")', () => join2(vArr(arrayOf([s('a'), NULL])))),
	p('join.empty', 'Join(Array(), "|")', () => join2(vArr(arrayOf([])))),
	p('join.notarray', 'Join("abc")', () => join(s('abc'), undefined, E)),
	p('filter.basic', 'Filter(Array("apple", "berry", "grape"), "ap")', () =>
		filter(
			vArr(arrayOf([s('apple'), s('berry'), s('grape')])),
			s('ap'),
			undefined,
			undefined,
			false,
			E,
		),
	),
	p('filter.exclude', 'Filter(Array("apple", "berry"), "ap", False)', () =>
		filter(vArr(arrayOf([s('apple'), s('berry')])), s('ap'), FALSE, undefined, false, E),
	),
	p('filter.text', 'Filter(Array("Apple", "berry"), "ap", True, vbTextCompare)', () =>
		filter(vArr(arrayOf([s('Apple'), s('berry')])), s('ap'), TRUE, i(1), false, E),
	),
	// StrConv
	p('strconv.proper', 'StrConv("hello wORLD-foo bar", vbProperCase)', () =>
		strConv(s('hello wORLD-foo bar'), i(3), E),
	),
	p('strconv.upper', 'StrConv("abc", vbUpperCase)', () => strConv(s('abc'), i(1), E)),
	p('strconv.fromunicode.len', 'LenB(StrConv("abcd", vbFromUnicode))', () =>
		vLng((strConv(s('abcd'), i(128), E) as { v: string }).v.length * 2),
	),
	p('strconv.roundtrip', 'StrConv(StrConv("abc", vbFromUnicode), vbUnicode)', () =>
		strConv(strConv(s('abc'), i(128), E), i(64), E),
	),
	// Conversions
	p('hex.int.neg', 'Hex(-1)', () => hex(i(-1), E)),
	p('hex.lng.neg', 'Hex(-1&)', () => hex(vLng(-1), E)),
	p('hex.dbl.neg', 'Hex(-1#)', () => hex(vDbl(-1), E)),
	p('hex.dbl.round', 'Hex(2.5)', () => hex(vDbl(2.5), E)),
	p('hex.byte', 'Hex(CByte(255))', () => hex(vByte(255), E)),
	p('hex.byte.small', 'Hex(CByte(5))', () => hex(vByte(5), E)),
	p('hex.empty', '!Dim x As Variant: v = Hex(x)', () => hex(EMPTY, E)),
	p('hex.null', 'Hex(Null)', () => hex(NULL, E)),
	p('hexS.null', 'Hex$(Null)', () => hexS(NULL, E)),
	p('hex.big', 'Hex(4294967296#)', () => hex(vDbl(4_294_967_296), E)),
	p('hex.llng', 'Hex(CLngLng(-1))', () => hex(vLLng(-1n), E)),
	p('hex.str', 'Hex("255")', () => hex(s('255'), E)),
	p('hex.bool', 'Hex(True)', () => hex(TRUE, E)),
	p('hex.cur', 'Hex(CCur(-1))', () => hex(vCur(-10_000n), E)),
	p('oct.basic', 'Oct(8)', () => oct(i(8), E)),
	p('oct.neg', 'Oct(-1)', () => oct(i(-1), E)),
	p('str.pos', 'Str(5)', () => str(i(5), E)),
	p('str.neg', 'Str(-5)', () => str(i(-5), E)),
	p('str.half', 'Str(0.5)', () => str(vDbl(0.5), E)),
	p('str.neghalf', 'Str(-0.5)', () => str(vDbl(-0.5), E)),
	p('str.null', 'Str(Null)', () => str(NULL, E)),
	p('str.string', 'Str("12")', () => str(s('12'), E)),
	p('str.bool', 'Str(True)', () => str(TRUE, E)),
	p('str.date', 'Str(DateSerial(2020,1,5))', () => str(vDate(43_835), E)),
	p('str.empty', '!Dim x As Variant: v = Str(x)', () => str(EMPTY, E)),
	p('str.cur', 'Str(CCur(1.5))', () => str(vCur(15_000n), E)),
	p('str.sng', 'Str(CSng(1.1))', () => str(vSng(1.1), E)),
	p('val.basic', 'Val("12.5abc")', () => val(s('12.5abc'), E)),
	p('val.spaces', 'Val(" 1 2 3")', () => val(s(' 1 2 3'), E)),
	p('val.hex', 'Val("&HFF")', () => val(s('&HFF'), E)),
	p('val.hex.neg', 'Val("&HFFFF")', () => val(s('&HFFFF'), E)),
	p('val.hex.long', 'Val("&HFFFFFFFF")', () => val(s('&HFFFFFFFF'), E)),
	p('val.oct', 'Val("&O17")', () => val(s('&O17'), E)),
	p('val.exp', 'Val("1.5e3x")', () => val(s('1.5e3x'), E)),
	p('val.d', 'Val("2d2")', () => val(s('2d2'), E)),
	p('val.none', 'Val("abc")', () => val(s('abc'), E)),
	p('val.comma', 'Val("1,234")', () => val(s('1,234'), E)),
	p('val.neg', 'Val("- 5")', () => val(s('- 5'), E)),
	p('val.dots', 'Val("1.2.3")', () => val(s('1.2.3'), E)),
	p('val.null', 'Val(Null)', () => val(NULL, E)),
	p('val.num', 'Val(12.5)', () => val(vDbl(12.5), E)),
	p('error.msg', 'Error(11)', () => error(i(11), E)),
	p('error.zero', 'Error(0)', () => error(i(0), E)),
	p('error.unknown', 'Error(1234)', () => error(i(1234), E)),
	p('error.big', 'Error(70000)', () => error(vLng(70_000), E)),
	p('error.457', 'Error(457)', () => error(i(457), E)),
	p('error.40000', 'Error(40000)', () => error(vLng(40_000), E)),
	p('error.neg', 'Error(-1)', () => error(i(-1), E)),
	p('error.32767', 'Error(32767)', () => error(i(32_767), E)),
	p('hex.str.neg', 'Hex("-1")', () => hex(s('-1'), E)),
	p('cverr.big', 'CVErr(70000)', () => cVErr(vLng(70_000), E)),
	p('cverr.vartype', 'VarType(CVErr(5))', () => varType(cVErr(i(5), E))),
	p('cstr.null', 'CStr(Null)', () => cStr(NULL, E)),
	p('cbool.str', 'CBool("False")', () => cBool(s('False'), E)),
	p('clng.round', 'CLng(-0.5)', () => cLng(vDbl(-0.5), E)),
	p('cdbl.date', 'CDbl(DateSerial(2020,1,5))', () => cDbl(vDate(43_835), E)),
	p('str.hex.ffff', 'CLng("&HFFFFFFFF")', () => cLng(s('&HFFFFFFFF'), E)),
	p('str.hex.int', 'CInt("&HFFFF")', () => cInt(s('&HFFFF'), E)),
	p('str.hex.dbl', 'CDbl("&H100000000")', () => cDbl(s('&H100000000'), E)),
	p('isnumeric.str', 'IsNumeric("1e5")', () => isNumeric(s('1e5'), E)),
	p('isnumeric.hex', 'IsNumeric("&H10")', () => isNumeric(s('&H10'), E)),
	p('isnumeric.bad', 'IsNumeric("1a")', () => isNumeric(s('1a'), E)),
	p('isnumeric.empty.str', 'IsNumeric("")', () => isNumeric(s(''), E)),
	p('isnumeric.empty', '!Dim x As Variant: v = IsNumeric(x)', () => isNumeric(EMPTY, E)),
	p('isnumeric.date', 'IsNumeric(DateSerial(2020,1,1))', () => isNumeric(vDate(43_831), E)),
	p('isnumeric.bool', 'IsNumeric(True)', () => isNumeric(TRUE, E)),
	p('isnumeric.null', 'IsNumeric(Null)', () => isNumeric(NULL, E)),
	// Interaction
	p('iif.true', 'IIf(1 > 0, "y", "n")', () => iif(TRUE, s('y'), s('n'), E)),
	p('iif.null', 'IIf(Null, "y", "n")', () => iif(NULL, s('y'), s('n'), E)),
	p('choose.basic', 'Choose(2, "a", "b", "c")', () => choose(i(2), [s('a'), s('b'), s('c')], E)),
	p('choose.frac', 'Choose(2.7, "a", "b", "c")', () =>
		choose(vDbl(2.7), [s('a'), s('b'), s('c')], E),
	),
	p('choose.out', 'Choose(4, "a", "b", "c")', () => choose(i(4), [s('a'), s('b'), s('c')], E)),
	p('choose.zero', 'Choose(0.5, "a", "b")', () => choose(vDbl(0.5), [s('a'), s('b')], E)),
	p('switch.basic', 'Switch(False, 1, True, 2)', () => switchOf([FALSE, i(1), TRUE, i(2)], E)),
	p('switch.none', 'Switch(False, 1)', () => switchOf([FALSE, i(1)], E)),
	p('partition.mid', 'Partition(15, 0, 99, 10)', () => partition(i(15), i(0), i(99), i(10), E)),
	p('partition.low', 'Partition(-1, 0, 99, 10)', () => partition(i(-1), i(0), i(99), i(10), E)),
	p('partition.high', 'Partition(150, 0, 99, 10)', () => partition(i(150), i(0), i(99), i(10), E)),
	p('partition.last', 'Partition(99, 0, 99, 7)', () => partition(i(99), i(0), i(99), i(7), E)),
	p('typename.arr', 'TypeName(Array(1))', () => typeName(vArr(arrayOf([i(1)])))),
	p('vartype.arr', 'VarType(Array(1))', () => varType(vArr(arrayOf([i(1)])))),
	p('vartype.split', 'VarType(Split("a"))', () =>
		varType(split(s('a'), undefined, undefined, undefined, false, E)),
	),
	p('typename.missing', '!v = TypeName(CVErr(448))', () => typeName(cVErr(i(448), E))),
	// Collection
	p('coll.count', '!Dim c As New Collection: c.Add 1: c.Add 2: v = c.Count', () =>
		coll(
			(c) => c.call('Add', [i(1)]),
			(c) => c.call('Add', [i(2)]),
			(c) => c.get('Count', []),
		),
	),
	p('coll.key', '!Dim c As New Collection: c.Add "x", "k": v = c("K")', () =>
		coll(
			(c) => c.call('Add', [s('x'), s('k')]),
			(c) => c.get('', [s('K')]),
		),
	),
	p('coll.dupkey', '!Dim c As New Collection: c.Add 1, "k": c.Add 2, "K": v = c.Count', () =>
		coll(
			(c) => c.call('Add', [i(1), s('k')]),
			(c) => c.call('Add', [i(2), s('K')]),
			(c) => c.get('Count', []),
		),
	),
	p('coll.badkey', '!Dim c As New Collection: c.Add 1, "k": v = c("z")', () =>
		coll(
			(c) => c.call('Add', [i(1), s('k')]),
			(c) => c.get('', [s('z')]),
		),
	),
	p('coll.badindex', '!Dim c As New Collection: c.Add 1: v = c(2)', () =>
		coll(
			(c) => c.call('Add', [i(1)]),
			(c) => c.get('', [i(2)]),
		),
	),
	p('coll.zeroindex', '!Dim c As New Collection: c.Add 1: v = c(0)', () =>
		coll(
			(c) => c.call('Add', [i(1)]),
			(c) => c.get('', [i(0)]),
		),
	),
	p('coll.before', '!Dim c As New Collection: c.Add "a": c.Add "b", , 1: v = c(1)', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Add', [s('b'), MISSING, i(1)]),
			(c) => c.get('', [i(1)]),
		),
	),
	p(
		'coll.after',
		'!Dim c As New Collection: c.Add "a": c.Add "b": c.Add "c", , , 1: v = c(2)',
		() =>
			coll(
				(c) => c.call('Add', [s('a')]),
				(c) => c.call('Add', [s('b')]),
				(c) => c.call('Add', [s('c'), MISSING, MISSING, i(1)]),
				(c) => c.get('', [i(2)]),
			),
	),
	p(
		'coll.before.key',
		'!Dim c As New Collection: c.Add "a", "ka": c.Add "b", , "ka": v = c(1)',
		() =>
			coll(
				(c) => c.call('Add', [s('a'), s('ka')]),
				(c) => c.call('Add', [s('b'), MISSING, s('ka')]),
				(c) => c.get('', [i(1)]),
			),
	),
	p(
		'coll.before.after',
		'!Dim c As New Collection: c.Add "a": c.Add "b", , 1, 1: v = c.Count',
		() =>
			coll(
				(c) => c.call('Add', [s('a')]),
				(c) => c.call('Add', [s('b'), MISSING, i(1), i(1)]),
				(c) => c.get('Count', []),
			),
	),
	p('coll.before.bad', '!Dim c As New Collection: c.Add "a": c.Add "b", , 5: v = c.Count', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Add', [s('b'), MISSING, i(5)]),
			(c) => c.get('Count', []),
		),
	),
	p(
		'coll.remove',
		'!Dim c As New Collection: c.Add "a", "k": c.Add "b": c.Remove "k": v = c(1)',
		() =>
			coll(
				(c) => c.call('Add', [s('a'), s('k')]),
				(c) => c.call('Add', [s('b')]),
				(c) => c.call('Remove', [s('k')]),
				(c) => c.get('', [i(1)]),
			),
	),
	p('coll.remove.bad', '!Dim c As New Collection: c.Remove 1', () =>
		coll((c) => c.call('Remove', [i(1)])),
	),
	p('coll.remove.past', '!Dim c As New Collection: c.Add "a": c.Remove 5', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Remove', [i(5)]),
		),
	),
	p('coll.remove.key', '!Dim c As New Collection: c.Add "a": c.Remove "zz"', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Remove', [s('zz')]),
		),
	),
	p('coll.item.neg', '!Dim c As New Collection: c.Add "a": v = c(-1)', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.get('', [i(-1)]),
		),
	),
	p('coll.after.bad', '!Dim c As New Collection: c.Add "a": c.Add "b", , , 3', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Add', [s('b'), MISSING, MISSING, i(3)]),
		),
	),
	p('coll.before.badkey', '!Dim c As New Collection: c.Add "a": c.Add "b", , "zz"', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Add', [s('b'), MISSING, s('zz')]),
		),
	),
	p('coll.numkey', '!Dim c As New Collection: c.Add "a", 5: v = c.Count', () =>
		coll(
			(c) => c.call('Add', [s('a'), i(5)]),
			(c) => c.get('Count', []),
		),
	),
	p('coll.dblindex', '!Dim c As New Collection: c.Add "a": c.Add "b": v = c(1.5)', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.call('Add', [s('b')]),
			(c) => c.get('', [vDbl(1.5)]),
		),
	),
	p('coll.strnumindex', '!Dim c As New Collection: c.Add "a": v = c("1")', () =>
		coll(
			(c) => c.call('Add', [s('a')]),
			(c) => c.get('', [s('1')]),
		),
	),
	p('coll.typename', '!Dim c As New Collection: v = TypeName(c)', () =>
		typeName({ vt: 9, v: collectionObject() }),
	),
];
