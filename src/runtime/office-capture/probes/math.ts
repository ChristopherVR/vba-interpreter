// VBA.Math, Fix and Int: result types, rounding, errors and the Rnd/Randomize sequences.
import { toStr } from '../../coerce';
import { CUR_MAX, CUR_MIN } from '../../fixed';
import { abs, atn, cos, exp, fix, int, log, round, sgn, sin, sqr, tan } from '../../math';
import { randomize, rnd } from '../../rnd';
import type { VbaEnv } from '../../env';
import { createSession, type VbaSession } from '../../session';
import {
	EMPTY,
	NULL,
	TRUE,
	vByte,
	vCur,
	vDate,
	vDbl,
	vDec,
	vInt,
	vLLng,
	vLng,
	vSng,
	vStr,
	type Value,
} from '../../value';
import { CAPTURE_ENV as L, type Probe } from '../probe';

const env: VbaEnv = L;
const p = (id: string, vba: string, run: () => Value): Probe => ({ id, vba, run });
const s = vStr;

/** Joins Rnd results as VBA's `&` does (CStr of each Single). */
function seq(session: VbaSession, count: number, arg?: Value): Value {
	const out: string[] = [];
	for (let i = 0; i < count; i++) out.push(rndText(rnd(session, arg)));
	return s(out.join(' '));
}
const rndText = (v: Value): string => toStr(v, L);
/** A session whose generator is in the state a fresh VBA project starts in. */
const fresh = (): VbaSession =>
	createSession({ locale: L.locale, clock: () => new Date(2020, 0, 1, 10, 0, 0) });

const typed: readonly [string, string, Value][] = [
	['int', 'CInt(-7)', vInt(-7)],
	['lng', 'CLng(-70000)', vLng(-70_000)],
	['sng', 'CSng(-2.5)', vSng(-2.5)],
	['dbl', '-2.5', vDbl(-2.5)],
	['cur', 'CCur(-2.5)', vCur(-25_000n)],
	['dec', 'CDec(-2.5)', vDec(-25n, 1)],
	['byte', 'CByte(7)', vByte(7)],
	['llng', 'CLngLng(-7)', vLLng(-7n)],
	['date', 'CDate(-2.5)', vDate(-2.5)],
	['str', '"-2.5"', s('-2.5')],
	['bool', 'True', TRUE],
	['empty', 'Empty', EMPTY],
	['null', 'Null', NULL],
];

const roundCases: readonly [number, number][] = [
	[2.5, 0],
	[3.5, 0],
	[-2.5, 0],
	[-3.5, 0],
	[0.5, 0],
	[1.5, 0],
	[2.675, 2],
	[2.665, 2],
	[1.005, 2],
	[0.125, 2],
	[0.135, 2],
	[1.15, 1],
	[1.25, 1],
	[1.35, 1],
	[2.345, 2],
	[123.4567, 3],
	[-1.005, 2],
	[1234.5678, 10],
	[0.0000005, 6],
	[0.0000015, 6],
	[12345678.125, 2],
	[1e15 + 0.5, 0],
	[0.285, 2],
	[8.345, 2],
	[9.995, 2],
	[0.045, 2],
	[5.015, 2],
];

export const probes: readonly Probe[] = [
	...typed.flatMap(([name, vba, v]) => [
		p(`abs.t.${name}`, `Abs(${vba})`, () => abs(v, env)),
		p(`fix.t.${name}`, `Fix(${vba})`, () => fix(v, env)),
		p(`int.t.${name}`, `Int(${vba})`, () => int(v, env)),
		p(`sgn.t.${name}`, `Sgn(${vba})`, () => sgn(v, env)),
		p(`round.t.${name}`, `Round(${vba})`, () => round(v, undefined, env)),
		p(`sqr.t.${name}`, `Sqr(Abs(${vba}))`, () => sqr(abs(v, env), env)),
		p(`exp.t.${name}`, `Exp(${vba})`, () => exp(v, env)),
	]),
	p('abs.int.min', 'Abs(CInt(-32768))', () => abs(vInt(-32_768), env)),
	p('abs.lng.min', 'Abs(CLng(-2147483648#))', () => abs(vLng(-2_147_483_648), env)),
	p('abs.cur.min', 'Abs(CCur("-922337203685477.5808"))', () =>
		abs(vCur(-9_223_372_036_854_775_808n), env),
	),
	p('abs.err', 'Abs(CVErr(5))', () => abs({ vt: 10, v: 5 }, env)),
	p('fix.cur.frac', 'Fix(CCur(-2.75))', () => fix(vCur(-27_500n), env)),
	p('int.cur.frac', 'Int(CCur(-2.75))', () => int(vCur(-27_500n), env)),
	p('int.dec.frac', 'Int(CDec("-2.000001"))', () => int(vDec(-2_000_001n, 6), env)),
	p('fix.dec.frac', 'Fix(CDec("-2.999"))', () => fix(vDec(-2_999n, 3), env)),
	p('int.sng.small', 'Int(CSng(-0.5))', () => int(vSng(-0.5), env)),
	p('fix.dbl.negzero', 'Fix(-0.5)', () => fix(vDbl(-0.5), env)),
	p('int.date.frac', 'Int(CDate(43835.75))', () => int(vDate(43_835.75), env)),
	p('int.badstr', 'Int("x")', () => int(s('x'), env)),
	p('int.big', 'Int(1E+300)', () => int(vDbl(1e300), env)),
	p('atn', 'Atn(1)', () => atn(vInt(1), env)),
	p('cos', 'Cos(1)', () => cos(vInt(1), env)),
	p('sin', 'Sin(1)', () => sin(vInt(1), env)),
	p('tan', 'Tan(1)', () => tan(vInt(1), env)),
	p('tan.halfpi', 'Tan(Atn(1) * 2)', () => tan(vDbl(Math.atan(1) * 2), env)),
	p('exp.1', 'Exp(1)', () => exp(vInt(1), env)),
	p('exp.709', 'Exp(709)', () => exp(vInt(709), env)),
	p('exp.710', 'Exp(710)', () => exp(vInt(710), env)),
	p('exp.neg', 'Exp(-1000)', () => exp(vInt(-1000), env)),
	p('log.e', 'Log(Exp(1))', () => log(vDbl(Math.E), env)),
	p('log.10', 'Log(10)', () => log(vInt(10), env)),
	p('log.0', 'Log(0)', () => log(vInt(0), env)),
	p('log.neg', 'Log(-1)', () => log(vInt(-1), env)),
	p('log.str', 'Log("100")', () => log(s('100'), env)),
	p('sqr.2', 'Sqr(2)', () => sqr(vInt(2), env)),
	p('sqr.neg', 'Sqr(-1)', () => sqr(vInt(-1), env)),
	p('sqr.null', 'Sqr(Null)', () => sqr(NULL, env)),
	p('atn.str', 'Atn("1")', () => atn(s('1'), env)),
	p('cos.big', 'Cos(1E+300)', () => cos(vDbl(1e300), env)),
	...['9.2E+18', '9.3E+18', '1E+18', '-9.3E+18'].flatMap((x) => [
		p(`cos.limit.${x}`, `Cos(${x})`, () => cos(vDbl(Number(x)), env)),
		p(`sin.limit.${x}`, `Sin(${x})`, () => sin(vDbl(Number(x)), env)),
		p(`tan.limit.${x}`, `Tan(${x})`, () => tan(vDbl(Number(x)), env)),
		p(`atn.limit.${x}`, `Atn(${x})`, () => atn(vDbl(Number(x)), env)),
	]),
	...['Atn', 'Cos', 'Log', 'Tan', 'Sin'].map((f) =>
		p(`${f.toLowerCase()}.null`, `${f}(Null)`, () =>
			({ Atn: atn, Cos: cos, Log: log, Tan: tan, Sin: sin })[f as 'Atn'](NULL, env),
		),
	),
	p('sgn.str', 'Sgn("-0")', () => sgn(s('-0'), env)),
	...roundCases.map(([x, n], i) =>
		p(`round.c${i}`, `Round(${x}, ${n})`, () => round(vDbl(x), vInt(n), env)),
	),
	p('round.sng.2', 'Round(CSng(2.675), 2)', () => round(vSng(2.675), vInt(2), env)),
	p('round.sng2', 'Round(CSng(1.5))', () => round(vSng(1.5), undefined, env)),
	...(
		[
			['max', '922337203685477.5807', CUR_MAX],
			['min', '-922337203685477.5808', CUR_MIN],
		] as const
	).flatMap(([id, value, scaled]) => [
		p(`fix.cur.${id}`, `Fix(CCur("${value}"))`, () => fix(vCur(scaled), env)),
		p(`int.cur.${id}`, `Int(CCur("${value}"))`, () => int(vCur(scaled), env)),
		...[0, 1, 2, 3, 4].map((digits) =>
			p(`round.cur.${id}.${digits}`, `Round(CCur("${value}"), ${digits})`, () =>
				round(vCur(scaled), vInt(digits), env),
			),
		),
	]),
	p('round.cur.2', 'Round(CCur(2.675), 2)', () => round(vCur(26_750n), vInt(2), env)),
	p('round.cur2', 'Round(CCur(2.665), 2)', () => round(vCur(26_650n), vInt(2), env)),
	p('round.cur.6', 'Round(CCur(2.6651), 6)', () => round(vCur(26_651n), vInt(6), env)),
	p('round.dec.2', 'Round(CDec("2.675"), 2)', () => round(vDec(2675n, 3), vInt(2), env)),
	p('round.dec2', 'Round(CDec("2.665"), 2)', () => round(vDec(2665n, 3), vInt(2), env)),
	p('round.int.2', 'Round(CInt(25), 2)', () => round(vInt(25), vInt(2), env)),
	p('round.neg.digits', 'Round(2.5, -1)', () => round(vDbl(2.5), vInt(-1), env)),
	p('round.str.2', 'Round("2.675", 2)', () => round(s('2.675'), vInt(2), env)),
	p('round.date.half', 'Round(CDate(43835.5))', () => round(vDate(43_835.5), undefined, env)),
	...[15, 16, 21, 22, 23, 28, 29, 30, 300].map((digits) =>
		p(`round.digits.${digits}`, `Round(1.5, ${digits})`, () => round(vDbl(1.5), vInt(digits), env)),
	),
	p('round.cur.digits.23', 'Round(CCur(1.5), 23)', () => round(vCur(15_000n), vInt(23), env)),
	p('round.dec.digits.29', 'Round(CDec(1.5), 29)', () => round(vDec(15n, 1), vInt(29), env)),
	p('round.int.digits.30', 'Round(CInt(1), 30)', () => round(vInt(1), vInt(30), env)),
	p('round.null.digits', 'Round(1.5, Null)', () => round(vDbl(1.5), NULL, env)),
	p('round.digits.dbl', 'Round(1.2345, 2.5)', () => round(vDbl(1.2345), vDbl(2.5), env)),
	// Rnd: a fresh project's sequence, Rnd(0), Rnd(negative), Randomize n.
	p('rnd.neg1', '!v = Rnd(-1) & " " & Rnd() & " " & Rnd() & " " & Rnd()', () => {
		const ses = fresh();
		return s([rndText(rnd(ses, vInt(-1))), (seq(ses, 3) as { v: string }).v].join(' '));
	}),
	p('rnd.neg1.zero', '!v = Rnd(-1) & " " & Rnd(0) & " " & Rnd(0)', () => {
		const ses = fresh();
		return s([rnd(ses, vInt(-1)), rnd(ses, vInt(0)), rnd(ses, vInt(0))].map(rndText).join(' '));
	}),
	...[-2, -0.5, -12345, -1e10].map((n) =>
		p(`rnd.neg.${n}`, `!v = Rnd(${n}) & " " & Rnd()`, () => {
			const ses = fresh();
			return s([rnd(ses, vDbl(n)), rnd(ses)].map(rndText).join(' '));
		}),
	),
	...[0, 1, 5, 42, 0.5, -3, 123456.789, 1e10].map((n) =>
		p(
			`randomize.${n}`,
			`!Dim x As Single: x = Rnd(-1): Randomize ${n}: v = Rnd() & " " & Rnd() & " " & Rnd()`,
			() => {
				const ses = fresh();
				rnd(ses, vInt(-1));
				randomize(ses, vDbl(n));
				return seq(ses, 3);
			},
		),
	),
	p('randomize.twice', '!Dim x As Single: x = Rnd(-1): Randomize 5: Randomize 5: v = Rnd()', () => {
		const ses = fresh();
		rnd(ses, vInt(-1));
		randomize(ses, vInt(5));
		randomize(ses, vInt(5));
		return rnd(ses);
	}),
	p('rnd.type', 'TypeName(Rnd())', () => s('Single')),
	p('rnd.pos', '!Dim x As Single: x = Rnd(-1): v = Rnd(5) & " " & Rnd(0.5)', () => {
		const ses = fresh();
		rnd(ses, vInt(-1));
		return s([rnd(ses, vInt(5)), rnd(ses, vDbl(0.5))].map(rndText).join(' '));
	}),
	p('rnd.str', '!Dim x As Single: x = Rnd(-1): v = Rnd("-1") & ""', () => {
		const ses = fresh();
		rnd(ses, vInt(-1));
		return s(rndText(rnd(ses, s('-1'))));
	}),
	p('rnd.null', '!v = Rnd(Null)', () => rnd(fresh(), NULL)),
];
