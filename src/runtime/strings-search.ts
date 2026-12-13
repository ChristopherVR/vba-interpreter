// VBA.Strings, part 2 ([MS-VBAL] 6.1.2.11): searching, replacing, splitting, joining and
// comparing. Each takes the Compare argument and, after it, the calling module's Option Compare
// (`optionCompare`), which applies when Compare is omitted; text compare follows text-search.ts
// (InStr, Replace, Split, Filter) and text-collate.ts (StrComp).
import { VbaArray } from './array';
import { scalar, toBool, toLng, toStr } from './coerce';
import { strCompare } from './compare';
import { compareCode, resolveCompareCode, type CompareMode } from './compare-mode';
import { DEFAULT_ENV, chargeWork, pollWork, WORK_REPORT_MIN, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkArraySize, checkStringLength } from './limits';
import { SearchText } from './text-search';
import { indexOfUtf16LeBytes } from './utf16-byte-search';
import { EMPTY_STR, given, NULL, VT, vArr, vInt, vLng, vStr, type Value } from './value';

const invalid = (): never => {
	throw new VbaRuntimeError(5);
};
const nullUse = (): never => {
	throw new VbaRuntimeError(94);
};

function strOrNull(v: Value, env: VbaEnv): string | undefined {
	v = scalar(v);
	// A String argument does not accept the Error values that an explicit CStr formats.
	if (v.vt === VT.Error) throw new VbaRuntimeError(13);
	return v.vt === VT.Null ? undefined : toStr(v, env);
}

function stringArg(input: Value, env: VbaEnv): string {
	return strOrNull(input, env) ?? nullUse();
}

/** A Start argument: a Long, Null raising 94. */
function startArg(v: Value, env: VbaEnv): number {
	const st = scalar(v);
	if (st.vt === 1) nullUse();
	return toLng(st, env);
}

/**
 * `InStr([start, ]s1, s2[, compare])`: the 1-based position of `s2` in `s1` from `start`, 0 when
 * absent, Null when either string is Null. Empty or Null strings bypass the positive-start check.
 * Executors pass `undefined` for an omitted start.
 */
export function inStr(
	start: Value | undefined,
	s1: Value,
	s2: Value,
	compare?: Value,
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const from = given(start) ? startArg(start, env) : 1;
	const code = compareCode(compare, env);
	const first = scalar(s1);
	const second = scalar(s2);
	if (first.vt === VT.Null || second.vt === VT.Null) return NULL;
	const a = stringArg(first, env);
	const b = stringArg(second, env);
	// Empty text returns before range and comparison-mode validation.
	chargeWork(env, a.length);
	if (a === '') return vLng(0);
	if (b === '') return vLng(from);
	const mode = resolveCompareCode(code, optionCompare, false);
	return searchForward(a, b, from, mode);
}

function searchForward(a: string, b: string, from: number, mode: CompareMode): Value {
	if (from < 1) invalid();
	if (from > a.length) return vLng(0);
	return vLng(SearchText.of(a, mode).indexOf(SearchText.of(b, mode), from - 1) + 1);
}

/** `InStrRev(s1, s2[, start[, compare]])`: searches backwards from `start` (-1 = the end). */
export function inStrRev(
	s1: Value,
	s2: Value,
	start?: Value,
	compare?: Value,
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Coerce typed parameters right to left before validating the numeric options.
	const code = compareCode(compare, env);
	let from = given(start) ? startArg(start, env) : -1;
	const b = stringArg(s2, env);
	const a = stringArg(s1, env);
	if (from === 0 || from < -1) invalid();
	const mode = resolveCompareCode(code, optionCompare, false);
	chargeWork(env, a.length);
	if (from === -1) from = a.length;
	if (from > a.length) return vLng(0);
	if (b === '') return vLng(from);
	return vLng(SearchText.of(a, mode).lastIndexOf(SearchText.of(b, mode), from) + 1);
}

/** `StrComp(s1, s2[, compare])`: -1, 0 or 1; Null when either is Null. */
export function strComp(
	s1: Value,
	s2: Value,
	compare?: Value,
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const code = compareCode(compare, env);
	const a = strOrNull(s1, env);
	const b = strOrNull(s2, env);
	if (a === undefined || b === undefined) return NULL;
	// Database comparison is rejected by Excel even when there is no text to collate.
	if (code === 2) invalid();
	if (a === '' || b === '') return vInt(Math.sign(a.length - b.length));
	const mode = resolveCompareCode(code, optionCompare, false);
	chargeWork(env, a.length);
	return vInt(strCompare(a, b, mode));
}

/**
 * `Replace(expression, find, replace[, start[, count[, compare]]])`: the result starts at
 * `start`; `count` -1 replaces all. Under text compare a match must cover whole characters
 * (Replace("straße", "ss", "S", , , 1) is "straSe", but "s" does not split the ß).
 */
export function replace(
	expression: Value,
	find: Value,
	replacement: Value,
	start?: Value,
	count?: Value,
	compare?: Value,
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const code = compareCode(compare, env);
	const max = given(count) ? toLng(scalar(count), env) : -1;
	const from = given(start) ? toLng(scalar(start), env) : 1;
	const r = stringArg(replacement, env);
	const f = stringArg(find, env);
	const s = stringArg(expression, env);
	chargeWork(env, s.length);
	if (from < 1 || max < -1) invalid();
	const mode = resolveCompareCode(code, optionCompare, false);
	if (from > s.length) return EMPTY_STR;
	const source = s.slice(from - 1);
	if (f === '' || max === 0) return vStr(source);
	const hay = SearchText.of(source, mode);
	const needle = SearchText.of(f, mode);
	let out = '';
	let at = 0;
	let done = 0;
	while (max === -1 || done < max) {
		const hit = hay.wholeMatch(needle, at);
		if (!hit) break;
		out += source.slice(at, hit.start) + r;
		checkStringLength(out.length, env.limits);
		at = hit.end;
		done++;
		if (done % WORK_REPORT_MIN === 0) pollWork(env);
	}
	out += source.slice(at);
	checkStringLength(out.length, env.limits);
	return out === '' ? EMPTY_STR : vStr(out);
}

/** A String() array with lower bound 0. */
function stringArray(items: readonly string[], env: VbaEnv): Value {
	checkArraySize(items.length, 1, env.limits);
	const a = new VbaArray(VT.String, [], { env });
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
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Excel coerces the numeric options first, then the source. A negative limit
	// below -1 fails before the delimiter is read, but not before the source.
	const code = compareCode(compare, env);
	const max = given(limit) ? toLng(scalar(limit), env) : -1;
	const s = stringArg(expression, env);
	chargeWork(env, s.length);
	if (max < -1 || (code !== undefined && code < 0)) invalid();
	const d = given(delimiter) ? stringArg(delimiter, env) : ' ';
	// Excel returns the original one-element array for an empty delimiter,
	// even with an empty source or limit zero. These cases do not compare text.
	if (d === '') return stringArray([s], env);
	if (s === '' || max === 0) return stringArray([], env);
	if (max === 1) return stringArray([s], env);
	const mode = resolveCompareCode(code, optionCompare, false);
	const hay = SearchText.of(s, mode);
	const needle = SearchText.of(d, mode);
	const parts: string[] = [];
	let at = 0;
	while (max === -1 || parts.length < max - 1) {
		const hit = hay.wholeMatch(needle, at);
		if (!hit) break;
		parts.push(s.slice(at, hit.start));
		checkArraySize(parts.length, 1, env.limits);
		at = hit.end;
	}
	parts.push(s.slice(at));
	return stringArray(parts, env);
}

/** Join and Filter accept String() and Variant(), or an unallocated array of any type. */
function stringList(v: Value, invalidArray: 5 | 13): VbaArray {
	v = scalar(v);
	if (v.vt !== VT.Array) throw new VbaRuntimeError(13);
	const a = v.v;
	if (a.rank !== 0 && (a.rank !== 1 || (a.elemVt !== VT.String && a.elemVt !== VT.Variant))) {
		throw new VbaRuntimeError(invalidArray);
	}
	return a;
}

/** `Join(sourceArray[, delimiter])`. */
export function join(source: Value, delimiter?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const items = stringList(source, 5).values();
	// An empty array returns before VBA attempts to coerce the delimiter.
	if (items.length === 0) return EMPTY_STR;
	const d = given(delimiter) ? stringArg(delimiter, env) : ' ';
	let out = '';
	items.forEach((item, i) => {
		const s = stringArg(item, env);
		const separator = i > 0 ? d : '';
		chargeWork(env, s.length);
		checkStringLength(out.length + separator.length + s.length, env.limits);
		out += separator + s;
	});
	return out === '' ? EMPTY_STR : vStr(out);
}

/** `Filter(sourceArray, match[, include[, compare]])`: a zero-based String array. */
export function filter(
	source: Value,
	match: Value,
	include?: Value,
	compare?: Value,
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Coerce the typed arguments before validating the array or comparison mode.
	const code = compareCode(compare, env);
	const keep = given(include) ? toBool(scalar(include), env) : true;
	const matchText = stringArg(match, env);
	const array = stringList(source, 13);
	// Empty Variant arrays and unallocated inputs return an unallocated String().
	// An allocated empty String() (for example Split("")) keeps the empty bounds.
	if (array.rank === 0 || (array.elemVt === VT.Variant && array.count === 0)) {
		return vArr(new VbaArray(VT.String, [], { env }));
	}
	const items = array.values().map((item) => stringArg(item, env));
	chargeWork(
		env,
		items.reduce((n, s) => n + s.length, 0),
	);
	// An empty match includes every item; empty source strings never match
	// a nonempty needle. Neither path needs to validate the comparison mode.
	if (matchText === '') return stringArray(keep ? items : [], env);
	if (!items.some((item) => item !== '')) return stringArray(keep ? [] : items, env);
	const mode = resolveCompareCode(code, optionCompare, false);
	const needle = SearchText.of(matchText, mode);
	return stringArray(
		items.filter((item) => SearchText.of(item, mode).includes(needle) === keep),
		env,
	);
}

/** `InStrB`: 1-based byte positions in the UTF-16LE form, including between code units. */
export function inStrB(
	start: Value | undefined,
	s1: Value,
	s2: Value,
	compare?: Value,
	_optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const from = given(start) ? startArg(start, env) : 1;
	// VBA coerces Compare, but byte comparison does not fold text or apply a module mode.
	compareCode(compare, env);
	const first = scalar(s1);
	const second = scalar(s2);
	if (first.vt === VT.Null || second.vt === VT.Null) return NULL;
	const a = stringArg(first, env);
	const b = stringArg(second, env);
	if (from < 1) invalid();
	if (from > a.length * 2) return vLng(0);
	if (b === '') return vLng(from);
	return vLng(indexOfUtf16LeBytes(a, b, from - 1, env) + 1);
}
