// VBA.Strings, part 2 ([MS-VBAL] 6.1.2.11): searching, replacing, splitting, joining and
// comparing. `optionText` is the calling module's `Option Compare Text`; it applies when the
// Compare argument is omitted.
import { VbaArray } from './array';
import { scalar, toBool, toLng, toStr } from './coerce';
import { strCompare } from './compare';
import { VbaRuntimeError } from './errors';
import { checkArraySize, checkStringLength } from './limits';
import { DEFAULT_ENV, given, type VbaEnv } from './session';
import { compareMode, prepare } from './text-util';
import { EMPTY_STR, NULL, VT, vArr, vInt, vLng, vStr, type Value } from './value';

const invalid = (): never => {
	throw new VbaRuntimeError(5);
};
const nullUse = (): never => {
	throw new VbaRuntimeError(94);
};

function strOrNull(v: Value, env: VbaEnv): string | undefined {
	v = scalar(v);
	return v.vt === 1 ? undefined : toStr(v, env.locale);
}

/**
 * `InStr([start, ]s1, s2[, compare])`: the 1-based position of `s2` in `s1` from `start`, 0 when
 * absent, Null when either string is Null. Executors pass `undefined` for an omitted start.
 */
export function inStr(
	start: Value | undefined,
	s1: Value,
	s2: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	let from = 1;
	if (given(start)) {
		const st = scalar(start);
		if (st.vt === 1) nullUse();
		from = toLng(st, env.locale);
		if (from < 1) invalid();
	}
	const text = compareMode(compare, optionText, env);
	const a = strOrNull(s1, env);
	const b = strOrNull(s2, env);
	if (a === undefined || b === undefined) return NULL;
	if (a === '') return vLng(0);
	if (b === '') return vLng(from);
	if (from > a.length) return vLng(0);
	return vLng(prepare(a, text).indexOf(prepare(b, text), from - 1) + 1);
}

/** `InStrRev(s1, s2[, start[, compare]])`: searches backwards from `start` (-1 = the end). */
export function inStrRev(
	s1: Value,
	s2: Value,
	start?: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const text = compareMode(compare, optionText, env);
	let from = -1;
	if (given(start)) {
		const st = scalar(start);
		if (st.vt === 1) nullUse();
		from = toLng(st, env.locale);
		if (from === 0 || from < -1) invalid();
	}
	const a = strOrNull(s1, env);
	const b = strOrNull(s2, env);
	if (a === undefined || b === undefined) return NULL;
	if (from === -1) from = a.length;
	if (from > a.length) return vLng(0);
	if (b === '') return vLng(from);
	const at = prepare(a, text).lastIndexOf(prepare(b, text), from - b.length);
	return vLng(from - b.length < 0 ? 0 : at + 1);
}

/** `StrComp(s1, s2[, compare])`: -1, 0 or 1; Null when either is Null. */
export function strComp(
	s1: Value,
	s2: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const text = compareMode(compare, optionText, env);
	const a = strOrNull(s1, env);
	const b = strOrNull(s2, env);
	if (a === undefined || b === undefined) return NULL;
	return vInt(strCompare(a, b, text, env.locale));
}

/**
 * `Replace(expression, find, replace[, start[, count[, compare]]])`: the result starts at
 * `start`; `count` -1 replaces all.
 */
export function replace(
	expression: Value,
	find: Value,
	replacement: Value,
	start?: Value,
	count?: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const text = compareMode(compare, optionText, env);
	const s = strOrNull(expression, env) ?? nullUse();
	const f = strOrNull(find, env) ?? nullUse();
	const r = strOrNull(replacement, env) ?? nullUse();
	const from = given(start) ? toLng(scalar(start), env.locale) : 1;
	const max = given(count) ? toLng(scalar(count), env.locale) : -1;
	if (from < 1 || max < -1) invalid();
	if (from > s.length) return EMPTY_STR;
	const source = s.slice(from - 1);
	if (f === '' || max === 0) return vStr(source);
	const hay = prepare(source, text);
	const needle = prepare(f, text);
	let out = '';
	let at = 0;
	let done = 0;
	while (max === -1 || done < max) {
		const hit = hay.indexOf(needle, at);
		if (hit < 0) break;
		out += source.slice(at, hit) + r;
		checkStringLength(out.length, env.limits);
		at = hit + f.length;
		done++;
	}
	out += source.slice(at);
	checkStringLength(out.length, env.limits);
	return out === '' ? EMPTY_STR : vStr(out);
}

/** A String() array with lower bound 0. */
function stringArray(items: readonly string[], env: VbaEnv): Value {
	checkArraySize(items.length, 1, env.limits);
	const a = new VbaArray(VT.String, [], { limits: env.limits });
	a.bounds = [{ lo: 0, hi: items.length - 1 }];
	a.data = items.map((s) => (s === '' ? EMPTY_STR : vStr(s)));
	return vArr(a);
}

/** `Split(expression[, delimiter[, limit[, compare]]])`: a zero-based String array. */
export function split(
	expression: Value,
	delimiter?: Value,
	limit?: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const text = compareMode(compare, optionText, env);
	const s = strOrNull(expression, env) ?? nullUse();
	const d = given(delimiter) ? (strOrNull(delimiter, env) ?? nullUse()) : ' ';
	const max = given(limit) ? toLng(scalar(limit), env.locale) : -1;
	if (max < -1) invalid();
	if (s === '' || max === 0) return stringArray([], env);
	if (d === '' || max === 1) return stringArray([s], env);
	const hay = prepare(s, text);
	const needle = prepare(d, text);
	const parts: string[] = [];
	let at = 0;
	while (max === -1 || parts.length < max - 1) {
		const hit = hay.indexOf(needle, at);
		if (hit < 0) break;
		parts.push(s.slice(at, hit));
		checkArraySize(parts.length, 1, env.limits);
		at = hit + d.length;
	}
	parts.push(s.slice(at));
	return stringArray(parts, env);
}

/** The one-dimensional array argument of Join and Filter (error 13 otherwise). */
function listOf(v: Value): VbaArray {
	v = scalar(v);
	if (v.vt !== 8192) throw new VbaRuntimeError(13);
	if (v.v.rank === 0) throw new VbaRuntimeError(9);
	if (v.v.rank !== 1) throw new VbaRuntimeError(5);
	return v.v;
}

/** `Join(sourceArray[, delimiter])`. */
export function join(source: Value, delimiter?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const a = listOf(source);
	const d = given(delimiter) ? (strOrNull(delimiter, env) ?? nullUse()) : ' ';
	let out = '';
	a.values().forEach((item, i) => {
		const s = strOrNull(item, env) ?? nullUse();
		out += (i > 0 ? d : '') + s;
		checkStringLength(out.length, env.limits);
	});
	return out === '' ? EMPTY_STR : vStr(out);
}

/** `Filter(sourceArray, match[, include[, compare]])`: a zero-based String array. */
export function filter(
	source: Value,
	match: Value,
	include?: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const text = compareMode(compare, optionText, env);
	const a = listOf(source);
	const m = prepare(strOrNull(match, env) ?? nullUse(), text);
	const keep = given(include) ? toBool(scalar(include), env.locale) : true;
	const items = a.values().map((item) => strOrNull(item, env) ?? nullUse());
	return stringArray(
		items.filter((s) => prepare(s, text).includes(m) === keep),
		env,
	);
}

/** `InStrB`: byte positions in the UTF-16LE form (matches start on character boundaries). */
export function inStrB(
	start: Value | undefined,
	s1: Value,
	s2: Value,
	compare?: Value,
	optionText = false,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const from = given(start)
		? vLng(Math.floor((toLng(scalar(start), env.locale) - 1) / 2) + 1)
		: undefined;
	const r = inStr(from, s1, s2, compare, optionText, env);
	return r.vt === 3 && r.v > 0 ? vLng(r.v * 2 - 1) : r;
}
