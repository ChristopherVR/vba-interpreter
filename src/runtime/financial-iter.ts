// NPV, IRR, MIRR and Rate ([MS-VBAL] 6.1.2.6.1.4-11). IRR and Rate iterate from a guess and give
// up with error 5 after a fixed number of tries, as VBA does.
import { scalar, toDbl } from './coerce';
import { VbaRuntimeError } from './errors';
import { fin, num } from './financial';
import { dueArg } from './financial-due';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { given } from './value';
import type { Value } from './value';

const invalid = (): never => {
	throw new VbaRuntimeError(5);
};

/** The tries IRR and Rate allow; fitted to Office's answers (which ones converge, and where). */
const TRIES = 40;
const EPSILON = 1e-7;
/** The step of Rate's forward-difference derivative. */
const STEP = 1e-6;

/** The cash flows of a one-dimensional numeric array argument. */
export function cashFlows(v: Value, env: VbaEnv): number[] {
	v = scalar(v);
	if (v.vt !== 8192) throw new VbaRuntimeError(13);
	const a = v.v;
	if (a.rank !== 1) throw new VbaRuntimeError(5);
	return a.values().map((x) => toDbl(x, env));
}

function npvCore(rate: number, flows: readonly number[]): number {
	if (rate === -1) return invalid();
	let sum = 0;
	let factor = 1;
	for (const f of flows) {
		factor *= 1 + rate;
		sum += f / factor;
	}
	return sum;
}

/** `NPV(rate, values())`. */
export function npv(rate: Value, values: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const flows = cashFlows(values, env);
	if (flows.length === 0) return invalid();
	return fin(npvCore(num(rate, env), flows));
}

/** Secant iteration from `guess` (and guess * 1.1) on f; error 5 without convergence. */
function solve(f: (r: number) => number, guess: number): number {
	let x0 = guess;
	let x1 = guess === 0 ? 0.1 : guess * 1.1;
	let f0 = f(x0);
	let f1 = f(x1);
	for (let i = 0; i < TRIES; i++) {
		if (!Number.isFinite(f0) || !Number.isFinite(f1)) break;
		if (f1 === f0) {
			if (Math.abs(f1) < EPSILON) return x1;
			break;
		}
		const x2 = x1 - (f1 * (x1 - x0)) / (f1 - f0);
		if (Math.abs(x2 - x1) < EPSILON * Math.max(1, Math.abs(x2))) return x2;
		x0 = x1;
		f0 = f1;
		x1 = x2;
		f1 = f(x1);
	}
	return invalid();
}

/**
 * Newton's method from `guess` with a forward-difference derivative, stopping once |f| is below
 * EPSILON; error 5 without convergence. Rate uses it: it converges from 0.1 where secant steps do
 * not (Rate(360, -1000, 150000)) and gives up where Office does (Rate(10, -100, 1000, , , 0.5)).
 */
function newton(f: (r: number) => number, guess: number): number {
	let x = guess;
	for (let i = 0; i <= TRIES; i++) {
		const fx = f(x);
		if (!Number.isFinite(fx)) break;
		if (Math.abs(fx) < EPSILON) return x;
		if (i === TRIES) break;
		const slope = (f(x + STEP) - fx) / STEP;
		if (!Number.isFinite(slope) || slope === 0) break;
		x -= fx / slope;
	}
	return invalid();
}

/** `IRR(values(), [guess = 0.1])`. */
export function irr(values: Value, guess?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const flows = cashFlows(values, env);
	if (!flows.some((x) => x > 0) || !flows.some((x) => x < 0)) return invalid();
	const g = given(guess) ? num(guess, env) : 0.1;
	// IRR is the rate where the NPV of all flows, the first at time 0, is zero.
	return fin(solve((r) => (r <= -1 ? Number.NaN : npvCore(r, flows) * (1 + r)), g));
}

/** `MIRR(values(), finance_rate, reinvest_rate)`. */
export function mirr(
	values: Value,
	financeRate: Value,
	reinvestRate: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const flows = cashFlows(values, env);
	const fr = num(financeRate, env);
	const rr = num(reinvestRate, env);
	const n = flows.length;
	if (n < 2 || fr === -1 || rr === -1) return invalid();
	const negatives = flows.map((x) => (x < 0 ? x : 0));
	const positives = flows.map((x) => (x > 0 ? x : 0));
	const negPv = npvCore(fr, negatives) * (1 + fr);
	const posFv = npvCore(rr, positives) * (1 + rr) ** n;
	if (negPv === 0 || posFv === 0) return invalid();
	return fin((-posFv / negPv) ** (1 / (n - 1)) - 1);
}

/** `Rate(nper, pmt, pv, [fv], [due], [guess = 0.1])`. */
export function rate(
	nper: Value,
	pmt: Value,
	pv: Value,
	fv?: Value,
	due?: Value,
	guess?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const n = num(nper, env);
	const p = num(pmt, env);
	const v = num(pv, env);
	const f = given(fv) ? num(fv, env) : 0;
	const d = dueArg(due, env);
	const g = given(guess) ? num(guess, env) : 0.1;
	if (n <= 0) return invalid();
	return fin(newton((r) => rateGap(r, n, p, v, d, f), g));
}

/** pv * (1 + r) ^ n + pmt * (1 + r * due) * ((1 + r) ^ n - 1) / r + fv, without overflow errors. */
function rateGap(r: number, n: number, p: number, v: number, d: number, f: number): number {
	if (r === 0) return v + p * n + f;
	const g = (1 + r) ** n;
	return v * g + (p * (1 + r * d) * (g - 1)) / r + f;
}
