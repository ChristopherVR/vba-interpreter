// Numbers from text and their limits: the per-type digit order (CLng("0E10") overflows although it
// is zero), long fractions, exponents, wide hex and octal, Decimal division rounding and the
// FormatNumber digit count (taken modulo 256).
import { div } from '../../arith';
import { convert, letAs } from '../../coerce';
import { val } from '../../conversion';
import { formatCurrency, formatNumber, formatPercent } from '../../format-fn';
import { dateAdd } from '../../datetime-calc';
import { year } from '../../datetime';
import { isDate, isNumeric } from '../../information';
import { len } from '../../strings';
import { VT, vCur, vDbl, vInt, vLng, vSng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as L, type Probe } from '../probe';

const probes: Probe[] = [];
const p = (id: string, vba: string, run: () => Value): void => {
	probes.push({ id, vba, run });
};
const s = vStr;
const C: Readonly<Record<string, number>> = {
	CByte: VT.Byte,
	CInt: VT.Integer,
	CLng: VT.Long,
	CLngLng: VT.LongLong,
	CSng: VT.Single,
	CDbl: VT.Double,
	CCur: VT.Currency,
	CDec: VT.Decimal,
	CBool: VT.Boolean,
	CDate: VT.Date,
};
/** `fn("text")` for a C* conversion function. */
const conv = (id: string, fn: string, text: string): void =>
	p(id, `${fn}("${text}")`, () => convert(C[fn] ?? VT.Variant, s(text), L));

const zeros70 = '0'.repeat(70);
conv('cint.longfrac', 'CInt', `1.${zeros70}`);
conv('clng.longfrac.half', 'CLng', `2.5${zeros70}1`);
conv('clng.longfrac.even', 'CLng', `2.5${zeros70}`);
conv('ccur.longfrac', 'CCur', `1.${zeros70}`);
conv('ccur.longfrac.up', 'CCur', `1.00005${zeros70}1`);
conv('ccur.longfrac.even', 'CCur', `1.00005${zeros70}`);
conv('cdec.longfrac', 'CDec', `1.${zeros70}`);
conv('cdec.longfrac.half', 'CDec', `2.5${zeros70}1`);
conv('cdbl.longfrac', 'CDbl', `1.${zeros70}`);
conv('cdec.lead.zeros', 'CDec', `0.${'0'.repeat(30)}5`);
conv('cdbl.lead.zeros', 'CDbl', `0.${'0'.repeat(30)}5`);
conv('cdec.29.sevens', 'CDec', '7'.repeat(29));
conv('cdec.29.nines', 'CDec', '9'.repeat(29));
conv('cdec.29.half', 'CDec', `1${'0'.repeat(28)}.5`);
conv('cdec.many.digits', 'CDec', '1.23456789012345678901234567890123');
for (const e of [5, 9, 10, 14, 15, 19, 20, 28, 29, 30, 40]) {
	conv(`ccur.0e${e}`, 'CCur', `0E${e}`);
	conv(`clng.0e${e}`, 'CLng', `0E${e}`);
}
for (const e of [28, 29, 30, 50]) conv(`cdec.0e${e}`, 'CDec', `0E${e}`);
conv('cint.0e4', 'CInt', '0E4');
conv('cint.0e5', 'CInt', '0E5');
conv('cint.0e6', 'CInt', '0E6');
conv('cbyte.0e2', 'CByte', '0E2');
conv('cbyte.0e3', 'CByte', '0E3');
conv('cbyte.0e30', 'CByte', '0E30');
conv('clnglng.0e18', 'CLngLng', '0E18');
conv('clnglng.0e19', 'CLngLng', '0E19');
conv('csng.0e50', 'CSng', '0E50');
conv('csng.0e400', 'CSng', '0E400');
conv('cdbl.0e50', 'CDbl', '0E50');
conv('cdbl.0e308', 'CDbl', '0E308');
conv('cdbl.0e309', 'CDbl', '0E309');
conv('cdbl.0e400', 'CDbl', '0E400');
conv('cdbl.0e-400', 'CDbl', '0E-400');
conv('cbool.0e50', 'CBool', '0E50');
conv('cbool.0e400', 'CBool', '0E400');
conv('clng.zeros', 'CLng', '00000000000');
conv('clng.0.0e10', 'CLng', '0.0E10');
conv('clng.00e9', 'CLng', '00E9');
conv('clng.0.5e9', 'CLng', '0.5E9');
conv('ccur.0.0e15', 'CCur', '0.0E15');
conv('ccur.00e14', 'CCur', '00E14');
conv('ccur.neg.0e15', 'CCur', '-0E15');
conv('cdec.000e28', 'CDec', '000E28');
conv('cdec.0.0e29', 'CDec', '0.0E29');
conv('ccur.1e-50', 'CCur', '1E-50');
conv('clng.1e-50', 'CLng', '1E-50');
conv('clng.5e-400', 'CLng', '5E-400');
conv('cdbl.1e-400', 'CDbl', '1E-400');
conv('cdbl.1e309', 'CDbl', '1E309');
conv('cdbl.1e99999', 'CDbl', '1E99999');
conv('cdbl.1e-99999', 'CDbl', '1E-99999');
conv('cdbl.1e100001', 'CDbl', '1E100001');
conv('cdbl.exp.space1', 'CDbl', '1E 5');
conv('cdbl.exp.space2', 'CDbl', '1 E5');
conv('cdbl.exp.space3', 'CDbl', '1E+ 5');
conv('cdbl.exp.space4', 'CDbl', '1E +5');
conv('cdbl.exp.space5', 'CDbl', '1 E 5');
conv('cdbl.exp.d', 'CDbl', '1D5');
conv('cdbl.parens.minus', 'CDbl', '(-5)');
conv('cdbl.trailing.minus', 'CDbl', '5 -');
conv('cdbl.cur.minus', 'CDbl', '$-5');
conv('cdbl.minus.cur', 'CDbl', '-$5');
conv('cdbl.hex64', 'CDbl', '&H8000000000000000');
conv('cdbl.hex17', 'CDbl', '&H1FFFFFFFFFFFFFFFF');
conv('cdbl.hex.lead0', 'CDbl', '&H00000000000000000FF');
conv('clng.hex17', 'CLng', '&H1FFFFFFFFFFFFFFFF');
conv('cdate.3000000', 'CDate', '3000000');
conv('cdate.2958465', 'CDate', '2958465');
conv('cdate.1e10', 'CDate', '1E+10');
conv('cdate.neg700000', 'CDate', '-700000');
// A literal or typed number outside the Date range raises 6, a Variant one 13.
const cdate = (id: string, vba: string, x: Value, typed: boolean): void =>
	p(`cdate.${id}`, vba, () => convert(VT.Date, x, L, typed));
cdate('num.3000000', 'CDate(3000000)', vLng(3_000_000), true);
cdate('dbl.3000000', 'CDate(3000000#)', vDbl(3_000_000), true);
cdate('num.neg700000', 'CDate(-700000)', vLng(-700_000), true);
cdate('num.1e300', 'CDate(1E+300)', vDbl(1e300), true);
cdate('long.var', '!Dim x As Long: x = 3000000: v = CDate(x)', vLng(3_000_000), true);
cdate('double.var', '!Dim x As Double: x = 3000000: v = CDate(x)', vDbl(3_000_000), true);
cdate('variant.long', '!Dim x: x = 3000000: v = CDate(x)', vLng(3_000_000), false);
cdate('variant.neg', '!Dim x: x = -700000: v = CDate(x)', vLng(-700_000), false);
cdate('variant.cur', '!Dim x: x = CCur(3000000): v = CDate(x)', vCur(30_000_000_000n), false);
cdate(
	'variant.dec',
	'!Dim x: x = CDec(3000000): v = CDate(x)',
	convert(VT.Decimal, vLng(3_000_000), L),
	false,
);
cdate('variant.1e300', '!Dim x: x = 1E+300: v = CDate(x)', vDbl(1e300), false);
cdate('variant.edge', '!Dim x: x = 2958465.9: v = CDate(x)', vDbl(2958465.9), false);
cdate('variant.past', '!Dim x: x = 2958466: v = CDate(x)', vLng(2_958_466), false);
p('let.date.variant', '!Dim d As Date, x: x = 3000000: d = x: v = d', () =>
	letAs(VT.Date, vLng(3_000_000), L, false),
);
p('let.date.long', '!Dim d As Date, x As Long: x = 3000000: d = x: v = d', () =>
	letAs(VT.Date, vLng(3_000_000), L, true),
);
p('year.variant.big', '!Dim x: x = 3000000: v = Year(x)', () => year(vLng(3_000_000), L));
p('isdate.variant.big', '!Dim x: x = 3000000: v = IsDate(x)', () => isDate(vLng(3_000_000), L));
p('dateadd.variant.big', '!Dim x: x = 3000000: v = DateAdd("d", 1, x)', () =>
	dateAdd(vStr('d'), vInt(1), vLng(3_000_000), L),
);

// CCur of a Double rounds half to even from the Double's exact binary value.
const ccur = (vba: string, x: number): void =>
	p(`ccur.dbl.${vba}`, `CCur(${vba})`, () => convert(VT.Currency, vDbl(x), L, true));
ccur('1.23465', 1.23465);
ccur('-1.23465', -1.23465);
ccur('1.23455', 1.23455);
ccur('1.23456', 1.23456);
ccur('-0.00005', -0.00005);
ccur('0.00005', 0.00005);
ccur('0.00015', 0.00015);
ccur('0.00025', 0.00025);
ccur('2.5E-05', 2.5e-5);
ccur('4.00005', 4.00005);
ccur('0.10005', 0.10005);
ccur('123456789.00005', 123456789.00005);
ccur('922337203685477#', 922337203685477);
ccur('922337203685477.5', 922337203685477.5);
ccur('1E+15', 1e15);
p('ccur.sng', 'CCur(CSng(1.23465))', () =>
	convert(VT.Currency, vSng(Math.fround(1.23465)), L, true),
);
const isNum = (id: string, text: string): void =>
	p(`isnumeric.${id}`, `IsNumeric("${text}")`, () => isNumeric(s(text), L));
isNum('0e50', '0E50');
isNum('0e400', '0E400');
isNum('1e400', '1E400');
isNum('1e99999', '1E99999');
isNum('exp.spaces', '1 E 5');
isNum('hex17', '&H1FFFFFFFFFFFFFFFF');
isNum('3000000', '3000000');
const v = (id: string, text: string): void =>
	p(`val.${id}`, `Val("${text}")`, () => val(s(text), L));
v('hex16', '&HFFFFFFFFFFFFFFFF');
v('hex17', '&H1FFFFFFFFFFFFFFFF');
v('hex.lead0', '&H0000000000000000000FF');
v('oct22', '&O1777777777777777777777');
v('oct22.over', '&O2000000000000000000000');
v('oct.long', '&O7777777777777777777777777');
v('oct.lead0', '&O00000000000000000000000017');
// A type character after the digits sets the width the value wraps to.
v('hex.long.suffix', '&HFFFF&');
v('hex.int.suffix', '&HFFFF%');
v('hex.int.suffix.8000', '&H8000%');
v('hex.int.suffix.wide', '&H1FFFF%');
v('hex.long.suffix.8000', '&H8000&');
v('hex.long.suffix.max', '&H7FFFFFFF&');
v('hex.long.suffix.ffffffff', '&HFFFFFFFF&');
v('hex.long.suffix.wide', '&HFFFFFFFFF&');
v('hex.longlong.suffix', '&HFFFF^');
v('hex.longlong.suffix.wide', '&HFFFFFFFFF^');
v('hex.longlong.suffix.all', '&HFFFFFFFFFFFFFFFF^');
v('hex.single.suffix', '&HFFFF!');
v('hex.single.suffix.wide', '&HFFFFFFFFF!');
v('hex.double.suffix', '&HFFFF#');
v('hex.double.suffix.wide', '&HFFFFFFFFF#');
v('hex.cur.suffix', '&HFFFF@');
v('hex.cur.suffix.wide', '&HFFFFFFFFF@');
v('hex.suffix.space', '&HFFFF &');
v('hex.suffix.inside', '&HFF&FF');
v('hex.wide', '&HFFFFFFFFF');
v('oct.long.suffix', '&O177777&');
v('dec.long.suffix', '12&');
v('radix.0', '&H1FFFFFFFF');
v('radix.1', '&H100000000');
v('radix.2', '&H7FFFFFFFFFFFFFFF');
v('radix.3', '&H8000000000000000');
v('radix.4', '&HFFFFFFFFFFFFFFFF#');
v('radix.5', '&HFFFFFFFF#');
v('radix.6', '&H8000000000000000#');
v('radix.7', '&H1FFFF&');
v('radix.8', '&H1FFFFFFFF&');
v('radix.9', '&H10000%');
v('radix.10', '&H8000000000000000^');
v('radix.11', '&O777777777777');
v('radix.12', '&O777777777777!');
v('radix.13', '&O377777&');
v('radix.14', '&O1777777%');
v('radix.15', '&H10000');
v('radix.16', '&H80000000');
v('radix.17', '&H800000000');
v('radix.18', '&H123456789');
v('radix.19', '&H123456789!');
v('radix.20', '&H123456789&');
v('radix.21', '&H8000!');
v('radix.22', '&H8000#');
v('radix.23', '&H8000@');
v('radix.24', '&H80000000!');
v('radix.25', '&H1FFFFFFFFFFFFFFFF!');
v('radix.26', '&H1FFFFFFFFFFFFFFFF&');
v('radix.27', '&H1FFFF%x');
p('isnumeric.hex.suffix', 'IsNumeric("&HFFFF&")', () => isNumeric(s('&HFFFF&'), L));
conv('clng.hex.suffix', 'CLng', '&HFFFF&');

// Decimal division rounds once, to the 29 digits that fit.
const dd = (id: string, a: string, b: number): void =>
	p(`decdiv.${id}`, `CDec("${a}") / ${b}`, () =>
		div(convert(VT.Decimal, s(a), L), vInt(b), true, L),
	);
dd('1', '806426', 533);
dd('2', '48448.8', 169);
dd('3', '62420.44', 939);
dd('4', '404626064042', 271);
dd('5', '6844404232420086044.46', 359);
dd('6', '100', 3);
dd('7', '2', 3);
dd('8', '1', 3);

// FormatNumber and FormatPercent take the digit count modulo 256; FormatCurrency stops at 255.
for (const d of [50, 99, 100, 127, 128, 200, 255, 256, 257, 300, 511, 512, 1000, 32767, 65536]) {
	p(`formatnumber.len.${d}`, `Len(FormatNumber(1, ${d}))`, () =>
		len(formatNumber(vInt(1), vLng(d), undefined, undefined, undefined, L), L),
	);
}
for (const d of [99, 100, 101, 127, 128, 255, 256, 300]) {
	p(`formatcurrency.len.${d}`, `Len(FormatCurrency(1, ${d}))`, () =>
		len(formatCurrency(vInt(1), vLng(d), undefined, undefined, undefined, L), L),
	);
}
p('formatnumber.256', 'FormatNumber(1.5, 256)', () =>
	formatNumber(vDbl(1.5), vLng(256), undefined, undefined, undefined, L),
);
p('formatnumber.256.neg', 'FormatNumber(-1.5, 256)', () =>
	formatNumber(vDbl(-1.5), vLng(256), undefined, undefined, undefined, L),
);
p('formatnumber.257.neg', 'FormatNumber(-1.5, 257)', () =>
	formatNumber(vDbl(-1.5), vLng(257), undefined, undefined, undefined, L),
);
p('formatnumber.300', 'FormatNumber(1, 300)', () =>
	formatNumber(vInt(1), vLng(300), undefined, undefined, undefined, L),
);
p('formatnumber.minus2', 'FormatNumber(1, -2)', () =>
	formatNumber(vInt(1), vInt(-2), undefined, undefined, undefined, L),
);
p('formatnumber.big', 'Len(FormatNumber(1, 2147483647))', () =>
	len(formatNumber(vInt(1), vLng(2_147_483_647), undefined, undefined, undefined, L), L),
);
p('formatnumber.over', 'FormatNumber(1, 2147483648#)', () =>
	formatNumber(vInt(1), vDbl(2_147_483_648), undefined, undefined, undefined, L),
);
p('formatpercent.256', 'FormatPercent(1, 256)', () =>
	formatPercent(vInt(1), vLng(256), undefined, undefined, undefined, L),
);
p('formatpercent.300', 'FormatPercent(1, 300)', () =>
	formatPercent(vInt(1), vLng(300), undefined, undefined, undefined, L),
);

export { probes };
