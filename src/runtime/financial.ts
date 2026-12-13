// VBA.Financial ([MS-VBAL] 6.1.2.6): annuities (FV, PV, Pmt, IPmt, PPmt, NPer, Rate), cash-flow
// measures (NPV, IRR, MIRR) and depreciation (DDB, SLN, SYD). Every result is a Double.
import { toDbl } from './coerce';
import { VbaRuntimeError } from './errors';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { dueArg } from './financial-due';
import { vDbl, type Value, given } from './value';

const invalid = (): never => {
	throw new VbaRuntimeError(5);
};

/** A finite Double result: an infinite one overflows (error 6), NaN is an invalid call (5). */
export function fin(x: number): Value {
	if (Number.isNaN(x)) return invalid();
	if (!Number.isFinite(x)) throw new VbaRuntimeError(6);
	return vDbl(x);
}

/** (1 + rate) ^ nper; an infinite power overflows (error 6) as VBA's does. */
export function growth(rate: number, nper: number): number {
	const g = (1 + rate) ** nper;
	if (!Number.isFinite(g)) throw new VbaRuntimeError(6);
	return g;
}

/** A financial argument as a JS number (a Double coercion). An internal helper. */
export const num = (v: Value, env: VbaEnv): number => toDbl(v, env);
const opt = (v: Value | undefined, env: VbaEnv): number => (given(v) ? toDbl(v, env) : 0);

/**
 * The future value behind `FV`, on plain numbers. `due` is 0 for payments at the end of each
 * period and 1 for the beginning. The result is not range-checked; error 6 when the growth
 * factor overflows.
 */
export function fvCore(rate: number, nper: number, pmt: number, pv: number, due: number): number {
	if (rate === 0) return -(pv + pmt * nper);
	const g = growth(rate, nper);
	return -(pv * g + (pmt * (1 + rate * due) * (g - 1)) / rate);
}

/**
 * The payment behind `Pmt`, on plain numbers (`due` as in {@link fvCore}). Error 5 when `nper`
 * is 0.
 */
export function pmtCore(rate: number, nper: number, pv: number, fv: number, due: number): number {
	if (nper === 0) return invalid();
	if (rate === 0) return -(pv + fv) / nper;
	const g = growth(rate, nper);
	return (-(fv + pv * g) * rate) / ((1 + rate * due) * (g - 1));
}

/** `FV(rate, nper, pmt, [pv], [due])`. */
export const fv = (
	rate: Value,
	nper: Value,
	pmt: Value,
	pv?: Value,
	due?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value =>
	fin(fvCore(num(rate, env), num(nper, env), num(pmt, env), opt(pv, env), dueArg(due, env)));

/** `PV(rate, nper, pmt, [fv], [due])`. */
export function pv(
	rate: Value,
	nper: Value,
	pmt: Value,
	fvArg?: Value,
	due?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const r = num(rate, env);
	const n = num(nper, env);
	const p = num(pmt, env);
	const f = opt(fvArg, env);
	const d = dueArg(due, env);
	if (r === 0) return fin(-(f + p * n));
	const g = growth(r, n);
	// Discounting by a zero growth factor (rate -1) divides by zero.
	if (g === 0) throw new VbaRuntimeError(11);
	return fin(-(f + (p * (1 + r * d) * (g - 1)) / r) / g);
}

/** `Pmt(rate, nper, pv, [fv], [due])`. */
export const pmt = (
	rate: Value,
	nper: Value,
	pvArg: Value,
	fvArg?: Value,
	due?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value =>
	fin(pmtCore(num(rate, env), num(nper, env), num(pvArg, env), opt(fvArg, env), dueArg(due, env)));

/**
 * The interest part of payment `per` behind `IPmt`, on plain numbers (`due` as in
 * {@link fvCore}). Error 5 unless `per` is at least 1 and less than `nper + 1`.
 */
export function ipmtCore(
	rate: number,
	per: number,
	nper: number,
	pv: number,
	fv: number,
	due: number,
): number {
	if (per < 1 || per >= nper + 1) return invalid();
	const p = pmtCore(rate, nper, pv, fv, due);
	if (due === 1 && per === 1) return 0;
	const balance = fvCore(rate, per - 1, p, pv, due);
	const interest = balance * rate;
	return due === 1 ? interest / (1 + rate) : interest;
}

/** `IPmt(rate, per, nper, pv, [fv], [due])`. */
export const ipmt = (
	rate: Value,
	per: Value,
	nper: Value,
	pvArg: Value,
	fvArg?: Value,
	due?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value =>
	fin(
		ipmtCore(
			num(rate, env),
			num(per, env),
			num(nper, env),
			num(pvArg, env),
			opt(fvArg, env),
			dueArg(due, env),
		),
	);

/** `PPmt(rate, per, nper, pv, [fv], [due])`. */
export function ppmt(
	rate: Value,
	per: Value,
	nper: Value,
	pvArg: Value,
	fvArg?: Value,
	due?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const r = num(rate, env);
	const pe = num(per, env);
	const n = num(nper, env);
	const p = num(pvArg, env);
	const f = opt(fvArg, env);
	const d = dueArg(due, env);
	const interest = ipmtCore(r, pe, n, p, f, d);
	return fin(pmtCore(r, n, p, f, d) - interest);
}

/** `NPer(rate, pmt, pv, [fv], [due])`. */
export function nper(
	rate: Value,
	pmtArg: Value,
	pvArg: Value,
	fvArg?: Value,
	due?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const r = num(rate, env);
	const p = num(pmtArg, env);
	const v = num(pvArg, env);
	const f = opt(fvArg, env);
	const d = dueArg(due, env);
	if (r === 0) {
		if (p === 0) return invalid();
		return fin(-(v + f) / p);
	}
	const k = p * (1 + r * d);
	if (k + v * r === 0) return invalid();
	const ratio = (k - f * r) / (k + v * r);
	if (!(ratio > 0) || r <= -1) return invalid();
	return fin(Math.log(ratio) / Math.log(1 + r));
}

/** `SLN(cost, salvage, life)`. */
export function sln(cost: Value, salvage: Value, life: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const l = num(life, env);
	const s = num(salvage, env);
	const c = num(cost, env);
	if (l === 0) return invalid();
	return fin((c - s) / l);
}

/** `SYD(cost, salvage, life, period)`. */
export function syd(
	cost: Value,
	salvage: Value,
	life: Value,
	period: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const p = num(period, env);
	const l = num(life, env);
	const s = num(salvage, env);
	const c = num(cost, env);
	if (l <= 0 || p <= 0 || p > l || s < 0) return invalid();
	return fin(((c - s) * (l - p + 1) * 2) / (l * (l + 1)));
}

/** `DDB(cost, salvage, life, period, [factor = 2])`. */
export function ddb(
	cost: Value,
	salvage: Value,
	life: Value,
	period: Value,
	factor?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Required Double arguments convert right to left, before the optional Variant factor.
	const p = num(period, env);
	const l = num(life, env);
	const s = num(salvage, env);
	const c = num(cost, env);
	const f = given(factor) ? num(factor, env) : 2;
	if (f <= 0 || l <= 0 || p <= 0 || p > l || s < 0) return invalid();
	if (c <= 0) return fin(0);
	// Excel VBA writes off assets with a life below two in one step. At exactly two,
	// only the first period receives that amount.
	if (l <= 2) return fin(l < 2 || p <= 1 ? c - s : 0);
	const rate = f / l;
	// A fractional period up to one uses the full first-period amount, including negative
	// depreciation when salvage exceeds cost.
	if (p <= 1) return fin(Math.min(c * rate, c - s));
	// Later fractional powers of a negative balance multiplier overflow in VBA.
	if (rate > 1 && !Number.isInteger(p)) throw new VbaRuntimeError(6);
	const before = c * (1 - rate) ** (p - 1);
	const after = c * (1 - rate) ** p;
	return fin(Math.max(0, Math.min(before - after, before - s)));
}
