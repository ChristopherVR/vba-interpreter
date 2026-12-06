// Operators and conversions an independent review found to differ: comparisons whose common type
// overflows, logical operators on Boolean text, Error values through C* functions and assignment,
// arithmetic edges, and the rounding of fractional arguments.
import { add, cat, div, idiv, mod, mul, sub } from '../../arith';
import { convert, letAs } from '../../coerce';
import { eq, gt, lt } from '../../compare';
import { hex } from '../../conversion';
import { format } from '../../format';
import { isNull, rgb } from '../../information';
import { choose } from '../../interaction';
import { and, eqv, imp, not, or, xor } from '../../logical';
import { fix, int, round } from '../../math';
import { ascW, chr, len, mid, space } from '../../strings';
import {
	EMPTY,
	FALSE,
	NULL,
	TRUE,
	VT,
	vByte,
	vCur,
	vDate,
	vDbl,
	vErr,
	vInt,
	vLng,
	vSng,
	vStr,
	type Value,
} from '../../value';
import { CAPTURE_ENV as L, type Probe } from '../probe';

const probes: Probe[] = [];
const p = (id: string, vba: string, run: () => Value): void => {
	probes.push({ id, vba, run });
};
const s = vStr;
const dec = (t: string): Value => convert(VT.Decimal, s(t), L);
const cur = (t: string): Value => convert(VT.Currency, s(t), L);
const str = (v: Value): Value => convert(VT.String, v, L);

// Comparisons: Currency, Date and Decimal against a number they cannot hold compare as Doubles.
p('cmp.date.bigdbl.typed', '!Dim a As Date: a = #1/1/2000#: v = (a < 1E+10)', () =>
	lt(vDate(36526), vDbl(1e10), 0, true, L),
);
p('cmp.date.bigdbl.variant', '!Dim a, b: a = #1/1/2000#: b = 1E+10: v = (a < b)', () =>
	lt(vDate(36526), vDbl(1e10), 0, false, L),
);
p('cmp.date.negdbl.typed', '!Dim a As Date: a = #1/1/2000#: v = (a > -1E+10)', () =>
	gt(vDate(36526), vDbl(-1e10), 0, true, L),
);
p('cmp.cur.bigdbl.typed', '!Dim a As Currency: a = 1: v = (a < 1E+20)', () =>
	lt(vCur(10_000n), vDbl(1e20), 0, true, L),
);
p('cmp.cur.bigdbl.variant', '!Dim a, b: a = CCur(1): b = 1E+20: v = (a < b)', () =>
	lt(vCur(10_000n), vDbl(1e20), 0, false, L),
);
p('cmp.cur.huge.eq', '!Dim a, b: a = CCur(1): b = 1E+300: v = (a = b)', () =>
	eq(vCur(10_000n), vDbl(1e300), 0, false, L),
);
p('cmp.cur.dbl.fine', '!Dim a, b: a = CCur(1): b = 1.00001: v = (a < b)', () =>
	lt(vCur(10_000n), vDbl(1.00001), 0, false, L),
);
p('cmp.dec.bigdbl.variant', '!Dim a, b: a = CDec(1): b = 1E+30: v = (a < b)', () =>
	lt(dec('1'), vDbl(1e30), 0, false, L),
);
p('cmp.dec.negdbl.variant', '!Dim a, b: a = CDec(1): b = -1E+30: v = (a > b)', () =>
	gt(dec('1'), vDbl(-1e30), 0, false, L),
);
p('cmp.dec.bigsng.variant', '!Dim a, b: a = CDec(1): b = CSng(1E+30): v = (a < b)', () =>
	lt(dec('1'), vSng(Math.fround(1e30)), 0, false, L),
);
p(
	'cmp.dec.dbl.precise',
	'!Dim a, b: a = CDec("0.1000000000000000055511151231"): b = 0.1: v = (a > b)',
	() => gt(dec('0.1000000000000000055511151231'), vDbl(0.1), 0, false, L),
);
p(
	'cmp.cur.bigdec.variant',
	'!Dim a, b: a = CCur(1): b = CDec("100000000000000000000"): v = (a < b)',
	() => lt(vCur(10_000n), dec('100000000000000000000'), 0, false, L),
);
p('cmp.date.bigdec.variant', '!Dim a, b: a = #1/1/2000#: b = CDec("1E+20"): v = (a < b)', () =>
	lt(vDate(36526), dec('1E+20'), 0, false, L),
);
p('cmp.date.str.variant', '!Dim a, b: a = #1/1/2000#: b = "1E+10": v = (a < b)', () =>
	lt(vDate(36526), s('1E+10'), 0, false, L),
);
p(
	'cmp.date.str.typed',
	'!Dim a As Date, b As String: a = #1/1/2000#: b = "1E+10": v = (a < b)',
	() => lt(vDate(36526), s('1E+10'), 0, true, L),
);
p('cmp.cur.str.typed', '!Dim a As Currency, b As String: a = 1: b = "1E+20": v = (a < b)', () =>
	lt(vCur(10_000n), s('1E+20'), 0, true, L),
);
p('cmp.err.null', '!v = IsNull(CVErr(5) = Null)', () => isNull(eq(vErr(5), NULL, 0, false, L)));
p('cmp.lng.sng.variant', '!Dim a, b: a = CLng(16777217): b = CSng(16777216): v = (a = b)', () =>
	eq(vLng(16_777_217), vSng(16_777_216), 0, false, L),
);

// Logical operators: a Variant String spelling a Boolean is that Boolean; a typed one is a number.
const typed = (id: string, vba: string, run: () => Value): void => p(`logic.${id}`, vba, run);
typed('and1', '"True" And 5', () => and(s('True'), vInt(5), true, L));
typed('and2', '"True" And CLng(5)', () => and(s('True'), vLng(5), true, L));
typed('and3', '"5" And True', () => and(s('5'), TRUE, true, L));
typed('and4', '" true " And True', () => and(s(' true '), TRUE, true, L));
typed('and6', '"True" And "5"', () => and(s('True'), s('5'), true, L));
typed('and7', '"abc" And True', () => and(s('abc'), TRUE, true, L));
typed('and9', '"1" And "3"', () => and(s('1'), s('3'), true, L));
typed('and12', '"5" And CByte(1)', () => and(s('5'), vByte(1), true, L));
typed('xor', '"True" Xor 0', () => xor(s('True'), vInt(0), true, L));
typed('eqv', '"True" Eqv True', () => eqv(s('True'), TRUE, true, L));
typed('imp', '"False" Imp False', () => imp(s('False'), FALSE, true, L));
typed('not1', 'Not "False"', () => not(s('False'), true, L));
typed('not3', 'Not "5.5"', () => not(s('5.5'), true, L));
const variant = (id: string, vba: string, run: () => Value): void => p(`logic.var.${id}`, vba, run);
variant('and.bool', '!Dim a: a = "True": v = a And True', () => and(s('True'), TRUE, false, L));
variant('and.str', '!Dim a, b: a = "True": b = "True": v = a And b', () =>
	and(s('True'), s('True'), false, L),
);
variant('or.num', '!Dim a: a = "1": v = a Or 2', () => or(s('1'), vInt(2), false, L));
variant('or.false', '!Dim a: a = "False": v = a Or 0', () => or(s('False'), vInt(0), false, L));
variant('not.bool', '!Dim a: a = "True": v = Not a', () => not(s('True'), false, L));
variant('not.num', '!Dim a: a = "5": v = Not a', () => not(s('5'), false, L));
variant('not.bad', '!Dim a: a = "abc": v = Not a', () => not(s('abc'), false, L));
variant('add.true', '!Dim a: a = "True": v = a + 1', () => add(s('True'), vInt(1), false, L));
p('cdbl.true', 'CDbl("True")', () => convert(VT.Double, s('True'), L));

// Error values: the C* functions read the code; assignment to a typed variable raises 13.
const ce = (id: string, fn: string, vt: number, code = 5): void =>
	p(`cverr.${id}`, `${fn}(CVErr(${code}))`, () => convert(vt, vErr(code), L));
ce('cint', 'CInt', VT.Integer);
ce('clng', 'CLng', VT.Long);
ce('cdbl', 'CDbl', VT.Double);
ce('csng', 'CSng', VT.Single);
ce('ccur', 'CCur', VT.Currency);
ce('cbyte', 'CByte', VT.Byte);
ce('clnglng', 'CLngLng', VT.LongLong);
ce('cbool', 'CBool', VT.Boolean);
ce('cbool0', 'CBool', VT.Boolean, 0);
ce('cdec', 'CDec', VT.Decimal);
ce('cdate', 'CDate', VT.Date);
ce('cstr', 'CStr', VT.String);
ce('cbyte300', 'CByte', VT.Byte, 300);
ce('cint65535', 'CInt', VT.Integer, 65535);
ce('clng448', 'CLng', VT.Long, 448);
p('cverr.cvar', 'CVar(CVErr(5))', () => vErr(5));
p('cverr.hex', 'Hex(CVErr(5))', () => hex(vErr(5), L));
p('cverr.cat', '!v = CVErr(5) & "x"', () => cat(vErr(5), s('x'), L));
for (const [id, type, vt] of [
	['string', 'String', VT.String],
	['integer', 'Integer', VT.Integer],
	['double', 'Double', VT.Double],
	['boolean', 'Boolean', VT.Boolean],
	['date', 'Date', VT.Date],
	['currency', 'Currency', VT.Currency],
] as const) {
	p(`cverr.let.${id}`, `!Dim t As ${type}: t = CVErr(5): v = t`, () => letAs(vt, vErr(5), L));
}

// Arithmetic edges.
p('add.date.over.variant', '!Dim a: a = CDate(2958465): v = a + 1', () =>
	add(vDate(2958465), vInt(1), false, L),
);
p('sub.date.under.variant', '!Dim a: a = CDate(-657434): v = a - 1', () =>
	sub(vDate(-657434), vInt(1), false, L),
);
p('mul.sng.over.variant', '!Dim a: a = CSng(3E+38): v = a * 10', () =>
	mul(vSng(3e38), vInt(10), false, L),
);
p('div.dec.zero.zero', '!Dim a: a = CDec(0): v = a / CDec(0)', () =>
	div(dec('0'), dec('0'), false, L),
);
p('mod.dec.big', 'CDec("100000000000") Mod 3', () => mod(dec('100000000000'), vInt(3), true, L));
p('idiv.cur.big', 'CCur(10000000000#) \\ 3', () => idiv(cur('10000000000'), vInt(3), true, L));
p('mod.neg.half', '-6.5 Mod 4', () => mod(vDbl(-6.5), vInt(4), true, L));
p('mod.byte.neg', 'CByte(7) Mod -2', () => mod(vByte(7), vInt(-2), true, L));
p('idiv.frac.zero', '2.5 \\ 0.4', () => idiv(vDbl(2.5), vDbl(0.4), true, L));
p('int.date.neg', 'CStr(Int(CDate(-1.25)))', () => str(int(vDate(-1.25), L)));
p('fix.date.neg', 'CStr(Fix(CDate(-1.25)))', () => str(fix(vDate(-1.25), L)));
p('round.date.neg', 'CStr(Round(CDate(-1.75)))', () => str(round(vDate(-1.75), undefined, L)));

// Fractional arguments round half to even.
p('choose.big', 'IsNull(Choose(1E+20, 1))', () => isNull(choose(vDbl(1e20), [vInt(1)], L)));
p('rgb.clamp', 'RGB(300, -0.4, 0)', () => rgb(vInt(300), vDbl(-0.4), vInt(0), L));
p('chr.half', 'AscW(Chr(65.5))', () => ascW(chr(vDbl(65.5), L), L));
p('mid.start.half', 'Mid("abcdef", 2.5, 2)', () => mid(s('abcdef'), vDbl(2.5), vInt(2), L));
p('space.half', 'Len(Space(2.5))', () => len(space(vDbl(2.5), L), L));

// Format with a Null or Empty format.
p('format.null.fmt', 'Format(5, Null)', () => format(vInt(5), NULL, undefined, undefined, L));
p('format.empty.fmt', '!Dim e: v = Format(5, e)', () =>
	format(vInt(5), EMPTY, undefined, undefined, L),
);
// Custom formats: the first placeholder of the first section decides number or date for all
// sections; letters that are not placeholders of that kind are literal text.
const fmt = (id: string, value: string, f: string, x: Value): void =>
	p(`format.${id}`, `Format(${value}, "${f.replaceAll('"', '""')}")`, () =>
		format(x, s(f), undefined, undefined, L),
	);
fmt('neg.section.text', '-3.5', '0.0;neg 0.0;z', vDbl(-3.5));
fmt('zero.section.text', '0', '0.0;neg 0.0;z', vInt(0));
fmt('neg.section.n', '-3.5', '0.0;n 0.0', vDbl(-3.5));
fmt('neg.section.nn', '-3.5', '0.0;nn 0.0', vDbl(-3.5));
fmt('neg.section.ab', '-3.5', '0.0;ab 0.0', vDbl(-3.5));
fmt('neg.section.m', '-5', '0;m 0', vInt(-5));
fmt('number.then.m', '5', '0 m', vInt(5));
fmt('number.then.neg', '5', '0 neg', vInt(5));
fmt('number.then.letters', '5', '0 x y z', vInt(5));
fmt('number.then.h', '1.5', '0.0 h', vDbl(1.5));
fmt('number.then.d', '5', '# d', vInt(5));
fmt('number.then.q', '5', '0 q', vInt(5));
fmt('number.then.w', '5', '0 w', vInt(5));
fmt('number.then.s', '5', '0 s', vInt(5));
fmt('number.then.y', '5', '0 y', vInt(5));
fmt('number.then.c', '5', '0 c', vInt(5));
fmt('number.then.ampm', '5', '0 AM/PM', vInt(5));
fmt('number.then.hh', '5', '0 hh', vInt(5));
fmt('number.then.mm', '3.5', '0.0 mm', vDbl(3.5));
fmt('date.then.zero', '3.5', 'mm 0.0', vDbl(3.5));
fmt('date.n.first', '5', 'n0', vInt(5));
fmt('date.d.first', '5', 'd 0', vInt(5));
fmt('date.c.after.text', '5', 'abc 0', vInt(5));
fmt('null.fourth', 'Null', '0;0;0;null', NULL);
fmt('null.fourth.escaped', 'Null', '0;0;0;\\n\\u\\l\\l', NULL);
fmt('null.fourth.quoted', 'Null', '0;0;0;"Nil"', NULL);
fmt('null.fourth.empty', 'Null', '0;0;0;', NULL);
fmt('null.three', 'Null', '0;0;0', NULL);
fmt('null.fifth', 'Null', '0;0;0;null;x', NULL);
fmt('empty.fourth', 'Empty', '0;0;0;null', EMPTY);
fmt('empty.fourth.n', 'Empty', '0;0;z;n', EMPTY);
fmt('null.string.second', 'Null', '@;n', NULL);
fmt('zero.empty.sections', '0', '0;-0;;', vInt(0));
p('format.many.zeros', 'Len(Format(1, "0." & String(300, "0")))', () =>
	len(format(vInt(1), s(`0.${'0'.repeat(300)}`), undefined, undefined, L), L),
);

export { probes };
