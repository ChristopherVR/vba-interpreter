// Conformance probes: one VBA expression (or statement block) per probe, run in real Excel by
// capture-excel.ps1 and by this runtime, compared as "TypeName|CStr" (or "ERR:n").
import { toStr } from '../coerce';
import { VbaRuntimeError } from '../errors';
import { typeNameOf } from '../information';
import { makeEnv } from '../env';
import { makeLocale } from '../locale';
import type { Value } from '../value';

export interface Probe {
	/** Unique within its area. */
	readonly id: string;
	/**
	 * A VBA expression, or statements starting with "!" that assign the result to `v`
	 * (a Variant declared for each probe; each probe is its own Function, so `Dim` is allowed).
	 */
	readonly vba: string;
	/** Run in a module with `Option Compare Text`. */
	readonly text?: boolean;
	/** This runtime's answer. */
	readonly run: () => Value;
}

/**
 * The regional settings of the machine the expected values were captured on (en-US with an ISO
 * short date). Probes that format or parse dates pass it to the runtime.
 */
export const CAPTURE_LOCALE = makeLocale({
	shortDate: 'yyyy-mm-dd',
	dateOrder: 'ymd',
	dateSep: '-',
});

/** An environment with the capture locale (no Like cache, the machine clock). */
export const CAPTURE_ENV = makeEnv({ locale: CAPTURE_LOCALE });

/**
 * A VBA expression for a JavaScript string: printable ASCII in quotes, every other code unit as
 * ChrW(n), joined with &. Probes over non-ASCII text use it so the module stays ASCII.
 */
export function vbaText(s: string): string {
	if (s === '') return '""';
	const parts: string[] = [];
	let run = '';
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		if (c >= 0x20 && c < 0x7f) {
			run += c === 0x22 ? '""' : s[i];
			continue;
		}
		if (run) parts.push(`"${run}"`);
		run = '';
		parts.push(`ChrW(${c})`);
	}
	if (run) parts.push(`"${run}"`);
	return parts.join(' & ');
}

/** The answer as capture-excel.ps1's `R` function writes it. */
export function repr(run: () => Value): string {
	let v: Value;
	try {
		v = run();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return `ERR:${e.number}`;
		throw e;
	}
	return reprValue(v);
}

function reprValue(v: Value): string {
	const t = typeNameOf(v);
	if (v.vt === 9 || v.vt === 0 || v.vt === 1) return `${t}|`;
	if (v.vt === 8192) {
		const a = v.v;
		try {
			const lo = a.lbound(1);
			const hi = a.ubound(1);
			const parts: string[] = [];
			for (let i = lo; i <= hi; i++) parts.push(reprValue(a.get([i])));
			return `${t}|${lo}..${hi}:${parts.join(';')}`;
		} catch (e) {
			if (e instanceof VbaRuntimeError) return `${t}|ERR:${e.number}`;
			throw e;
		}
	}
	try {
		return `${t}|${toStr(v, CAPTURE_ENV)}`;
	} catch (e) {
		if (e instanceof VbaRuntimeError) return `${t}|ERR:${e.number}`;
		throw e;
	}
}
