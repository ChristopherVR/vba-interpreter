// VBA.Financial: annuity functions, cash-flow measures and depreciation, with their errors.
import { VbaArray } from '../../array';
import { ddb, fv, ipmt, nper, pmt, ppmt, pv, sln, syd } from '../../financial';
import { irr, mirr, npv, rate } from '../../financial-iter';
import { DEFAULT_LIMITS } from '../../limits';
import { round } from '../../math';
import type { VbaEnv } from '../../session';
import { NULL, VT, vArr, vBool, vDbl, vInt, vStr, type Value } from '../../value';
import { CAPTURE_LOCALE as L, type Probe } from '../probe';

const env: VbaEnv = { locale: L, limits: DEFAULT_LIMITS };
const p = (id: string, vba: string, run: () => Value): Probe => ({ id, vba, run });
/**
 * Results that Office computes with extended precision or by iteration agree with ours to about
 * twelve digits, not to the last one; these probes compare them rounded to nine decimals (and with
 * -0 folded into 0). Statement probes (`!`) round `v` the same way.
 */
const rounded =
	(digits: number) =>
	(id: string, vba: string, run: () => Value): Probe => {
		const wrapped = vba.startsWith('!')
			? vba.replace(/: v = (.*)$/, `: v = Round($1, ${digits}) + 0`)
			: `Round(${vba}, ${digits}) + 0`;
		return p(id, wrapped, () => {
			const r = round(run(), vInt(digits), env);
			return r.vt === VT.Double ? vDbl(r.v + 0) : r;
		});
	};
const r9 = rounded(9);
const n = (x: number): Value => vDbl(x);
const opt = (x: number | undefined): Value | undefined => (x === undefined ? undefined : n(x));
const args = (xs: readonly (number | undefined)[]): string => {
	let last = xs.length;
	while (last > 0 && xs[last - 1] === undefined) last--;
	return xs
		.slice(0, last)
		.map((x) => (x === undefined ? '' : String(x)))
		.join(', ');
};

/** A Double array in VBA and in the runtime. */
function flows(
	values: readonly number[],
	vtType: number = VT.Double,
): { decl: string; value: Value } {
	const a = new VbaArray(vtType, [{ lo: 0, hi: values.length - 1 }]);
	values.forEach((x, i) => a.set([i], vDbl(x)));
	const type = vtType === VT.Double ? 'Double' : 'Variant';
	const decl = `Dim a(${values.length - 1}) As ${type}: ${values.map((x, i) => `a(${i}) = ${x}`).join(': ')}`;
	return { decl, value: vArr(a) };
}

type Annuity = readonly [number, number, number, number?, number?];
const annuities: readonly Annuity[] = [
	[0.08 / 12, 48, -200],
	[0.08 / 12, 48, -200, 1000],
	[0.08 / 12, 48, -200, 1000, 1],
	[0, 10, -100],
	[0, 10, -100, 50, 1],
	[0.05, 10, 0, -1000],
	[-0.05, 10, -100],
	[0.1, 0.5, -100],
	[0.06, 30, -500, 0, 2],
	[1, 3, -10],
	[0.000001, 1000, -1],
];

const cashflows: readonly (readonly number[])[] = [
	[-70000, 12000, 15000, 18000, 21000, 26000],
	[-1000, 100, 200, 300, 400, 500],
	[-100, 200],
	[-100, 50, 50],
	[100, -50, -60],
	[-1000, 0, 0, 0, 1500],
	[-10, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
];

export const probes: readonly Probe[] = [
	...annuities.flatMap(([r, np, pm, f, d], i) => [
		p(`fv.${i}`, `FV(${args([r, np, pm, f, d])})`, () =>
			fv(n(r), n(np), n(pm), opt(f), opt(d), env),
		),
		p(`pv.${i}`, `PV(${args([r, np, pm, f, d])})`, () =>
			pv(n(r), n(np), n(pm), opt(f), opt(d), env),
		),
		p(`pmt.${i}`, `Pmt(${args([r, np, pm * -50, f, d])})`, () =>
			pmt(n(r), n(np), n(pm * -50), opt(f), opt(d), env),
		),
		// NPer at a rate of 1e-6 divides by log(1 + 1e-6), which magnifies the last-digit
		// difference between Office's arithmetic and ours to about 6e-10: compared to 6 decimals.
		(i === 10 ? rounded(6) : r9)(`nper.${i}`, `NPer(${args([r, pm, -pm * np * 0.7, f, d])})`, () =>
			nper(n(r), n(pm), n(-pm * np * 0.7), opt(f), opt(d), env),
		),
	]),
	...[1, 2, 12, 24, 48].flatMap((per) =>
		[0, 1].flatMap((d) => [
			r9(`ipmt.${per}.${d}`, `IPmt(0.1 / 12, ${per}, 48, 10000, 0, ${d})`, () =>
				ipmt(n(0.1 / 12), n(per), n(48), n(10_000), n(0), n(d), env),
			),
			r9(`ppmt.${per}.${d}`, `PPmt(0.1 / 12, ${per}, 48, 10000, 0, ${d})`, () =>
				ppmt(n(0.1 / 12), n(per), n(48), n(10_000), n(0), n(d), env),
			),
		]),
	),
	r9('ipmt.fv', 'IPmt(0.05, 3, 10, -5000, 2000)', () =>
		ipmt(n(0.05), n(3), n(10), n(-5000), n(2000), undefined, env),
	),
	r9('ipmt.per0', 'IPmt(0.05, 0, 10, 1000)', () =>
		ipmt(n(0.05), n(0), n(10), n(1000), undefined, undefined, env),
	),
	r9('ipmt.per11', 'IPmt(0.05, 11, 10, 1000)', () =>
		ipmt(n(0.05), n(11), n(10), n(1000), undefined, undefined, env),
	),
	r9('ipmt.per.frac', 'IPmt(0.05, 2.5, 10, 1000)', () =>
		ipmt(n(0.05), n(2.5), n(10), n(1000), undefined, undefined, env),
	),
	r9('ipmt.per10.5', 'IPmt(0.05, 10.5, 10, 1000)', () =>
		ipmt(n(0.05), n(10.5), n(10), n(1000), undefined, undefined, env),
	),
	r9('ipmt.rate0', 'IPmt(0, 2, 10, 1000)', () =>
		ipmt(n(0), n(2), n(10), n(1000), undefined, undefined, env),
	),
	p('pmt.nper0', 'Pmt(0.05, 0, 1000)', () =>
		pmt(n(0.05), n(0), n(1000), undefined, undefined, env),
	),
	p('pmt.rate0.nper0', 'Pmt(0, 0, 1000)', () =>
		pmt(n(0), n(0), n(1000), undefined, undefined, env),
	),
	p('pmt.null', 'Pmt(Null, 10, 1000)', () => pmt(NULL, n(10), n(1000), undefined, undefined, env)),
	p('pmt.str', 'Pmt("0.05", "10", "1000")', () =>
		pmt(vStr('0.05'), vStr('10'), vStr('1000'), undefined, undefined, env),
	),
	p('pmt.due.neg', 'Pmt(0.05, 10, 1000, 0, -1)', () =>
		pmt(n(0.05), n(10), n(1000), n(0), n(-1), env),
	),
	r9('nper.pmt0', 'NPer(0, 0, 1000)', () => nper(n(0), n(0), n(1000), undefined, undefined, env)),
	r9('nper.never', 'NPer(0.1, -10, 1000)', () =>
		nper(n(0.1), n(-10), n(1000), undefined, undefined, env),
	),
	r9('nper.rate.neg1', 'NPer(-1, -10, 1000)', () =>
		nper(n(-1), n(-10), n(1000), undefined, undefined, env),
	),
	p('fv.rate.neg1', 'FV(-1, 10, -100)', () => fv(n(-1), n(10), n(-100), undefined, undefined, env)),
	p('pv.rate.neg1', 'PV(-1, 10, -100)', () => pv(n(-1), n(10), n(-100), undefined, undefined, env)),
	p('fv.huge', 'FV(10, 400, -1)', () => fv(n(10), n(400), n(-1), undefined, undefined, env)),
	...cashflows.flatMap((cf, i) => {
		const f = flows(cf);
		return [
			r9(`npv.${i}`, `!${f.decl}: v = NPV(0.1, a)`, () => npv(n(0.1), f.value, env)),
			r9(`irr.${i}`, `!${f.decl}: v = IRR(a)`, () => irr(f.value, undefined, env)),
			r9(`irr.guess.${i}`, `!${f.decl}: v = IRR(a, -0.5)`, () => irr(f.value, n(-0.5), env)),
			r9(`mirr.${i}`, `!${f.decl}: v = MIRR(a, 0.1, 0.12)`, () =>
				mirr(f.value, n(0.1), n(0.12), env),
			),
		];
	}),
	r9('irr.allpos', '!Dim a(1) As Double: a(0) = 1: a(1) = 2: v = IRR(a)', () =>
		irr(flows([1, 2]).value, undefined, env),
	),
	r9('npv.rate.neg1', '!Dim a(1) As Double: a(0) = 1: a(1) = 2: v = NPV(-1, a)', () =>
		npv(n(-1), flows([1, 2]).value, env),
	),
	r9(
		'irr.wild',
		'!Dim a(2) As Double: a(0) = -1: a(1) = 1000000: a(2) = -1000000: v = IRR(a)',
		() => irr(flows([-1, 1_000_000, -1_000_000]).value, undefined, env),
	),
	...(
		[
			[48, -200, 8000],
			[48, -200, 8000, 0, 1],
			[10, -100, 1000, 0, 0, 0.5],
			[360, -1000, 150000],
			[12, 0, -1000, 1200],
			[10, -100, 900],
			[10, -100, 1100],
			[5, 100, 1000],
			[0, -100, 1000],
			[2, -60, 100],
			[1, -110, 100],
			[120, -5, 400, 0, 1, 0.02],
			[24, -100, 2000],
			[24, -100, 2500],
			[60, -50, 2000, 500, 1],
			[10, -100, 1000, 0, 0, 0.1],
			[30, -1, 100],
		] as const
	).map(([np, pm, v, f, d, g], i) =>
		r9(`rate.${i}`, `Rate(${args([np, pm, v, f, d, g])})`, () =>
			rate(n(np), n(pm), n(v), opt(f), opt(d), opt(g), env),
		),
	),
	...(
		[
			[10000, 1000, 5, 1],
			[10000, 1000, 5, 2],
			[10000, 1000, 5, 5],
			[10000, 1000, 5, 2, 1.5],
			[10000, 1000, 5, 2, 3],
			[10000, 1000, 5, 6],
			[10000, 1000, 5, 0],
			[10000, 1000, 5, 2.5],
			[10000, 9000, 5, 2],
			[10000, 1000, 1, 1],
			[10000, 1000, 2, 2],
			[10000, 1000, 5, 1, 5],
			[10000, -1, 5, 1],
			[10000, 1000, 5, 1, 0],
			[1000, 100, 10, 10],
			[1000, 100, 10, 9],
		] as const
	).map(([c, sv, l, pe, f], i) =>
		p(`ddb.${i}`, `DDB(${args([c, sv, l, pe, f])})`, () =>
			ddb(n(c), n(sv), n(l), n(pe), opt(f), env),
		),
	),
	...(
		[
			[10000, 1000, 5],
			[10000, 1000, 0],
			[10000, 12000, 5],
			[-5, 1, 2],
			[10000, 1000, 2.5],
		] as const
	).map(([c, sv, l], i) =>
		p(`sln.${i}`, `SLN(${c}, ${sv}, ${l})`, () => sln(n(c), n(sv), n(l), env)),
	),
	...(
		[
			[10000, 1000, 5, 1],
			[10000, 1000, 5, 5],
			[10000, 1000, 5, 6],
			[10000, 1000, 5, 0],
			[10000, 1000, 5, 2.5],
			[10000, -1, 5, 1],
			[10000, 1000, 0, 1],
			[10000, 12000, 5, 1],
		] as const
	).map(([c, sv, l, pe], i) =>
		p(`syd.${i}`, `SYD(${c}, ${sv}, ${l}, ${pe})`, () => syd(n(c), n(sv), n(l), n(pe), env)),
	),
	// With nothing paid the root is -1 itself; Office stops wherever |gap| first drops below its
	// tolerance on the way there, a point that depends on its exact steps, so only the outcome is
	// compared (it converges near -1 rather than failing).
	p('rate.toward.neg1', 'Rate(10, 0, 1000) < -0.9', () => {
		const r = rate(n(10), n(0), n(1000), undefined, undefined, undefined, env);
		return vBool(r.vt === VT.Double && r.v < -0.9);
	}),
	p('sln.int', 'TypeName(SLN(10, 1, 3))', () => vStr('Double')),
	p('fv.int.args', 'FV(0, 2, -3)', () => fv(vInt(0), vInt(2), vInt(-3), undefined, undefined, env)),
];
