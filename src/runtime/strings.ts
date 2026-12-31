// VBA.Strings, part 1 ([MS-VBAL] 6.1.2.11): length, slicing, case, trimming, padding and
// character codes. Each Variant function returns Null for a Null string argument; its `$` twin
// (suffix `S`) returns a String and raises error 94 instead.
import { binaryString, byteAt, byteLength, replaceBytes, sliceBytes } from './binary-string';
import { stringValue } from './string-argument';
import { encodeRecord } from './files/binary';
import { scalar, toInt, toLng } from './coerce';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { ansiChar, ansiCode } from './ansi';
import { dbcsTable, isDbcs, isLead } from './dbcs';
import { toLower, toUpper } from './text-case';
import { udtMemoryBytes } from './udt-memory';
import { EMPTY_STR, NULL, VT, vByte, vInt, vLng, vStr, type Value, given } from './value';

const invalid = (): never => {
	throw new VbaRuntimeError(5);
};
const nullUse = (): never => {
	throw new VbaRuntimeError(94);
};

function str(v: Value, env: VbaEnv): string | undefined {
	return stringValue(v, env)?.v;
}

/** A Long argument that may not be negative. */
function count(v: Value, env: VbaEnv): number {
	const n = toLng(scalar(v), env);
	if (n < 0) invalid();
	return n;
}

const out = (s: string): Value => (s === '' ? EMPTY_STR : vStr(s));

/** Applies `f` to a string argument; Null gives Null. */
function wrapV(v: Value, env: VbaEnv, f: (s: string) => string): Value {
	const s = str(v, env);
	if (s === undefined) return NULL;
	checkStringLength(s.length, env.limits);
	chargeWork(env, s.length);
	return out(f(s));
}

/** Applies `f` to a string argument; Null raises error 94 (the `$` forms). */
function wrapS(v: Value, env: VbaEnv, f: (s: string) => string): Value {
	const s = str(v, env) ?? nullUse();
	checkStringLength(s.length, env.limits);
	chargeWork(env, s.length);
	return out(f(s));
}

/** `Len(s)`: the length of the string form; Null gives Null; a UDT, its record length. */
export function len(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	// A user-defined type: the bytes its record takes in a file (Excel: no padding, ANSI text).
	if (v.vt === 36)
		return vLng(encodeRecord(v, { variant: false }, false, env.locale.ansiCodePage, env).length);
	const s = str(v, env);
	return s === undefined ? NULL : vLng(s.length);
}

/** `LenB(s)`: UTF-16 string size or the padded in-memory size of a UDT. */
export function lenB(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	if (v.vt === 36) return vLng(udtMemoryBytes(v.v, env));
	const s = stringValue(v, env);
	return s === undefined ? NULL : vLng(byteLength(s));
}

/** The storage size `Len` reports for a variable of a declared non-Variant type: an Integer. */
export function lenOfType(vt: number): Value {
	const sizes: Record<number, number> = { 2: 2, 3: 4, 4: 4, 5: 8, 6: 8, 7: 8, 11: 2, 17: 1, 20: 8 };
	const size = sizes[vt];
	if (size === undefined) throw new VbaRuntimeError(13);
	return vInt(size);
}

/** The Long argument is coerced before the text, but range validation follows it. */
function sliceEdge(v: Value, n: Value, env: VbaEnv, right: boolean, width: 1 | 2): Value {
	const nUnits = toLng(scalar(n), env);
	const s = stringValue(v, env);
	if (s === undefined) return NULL;
	const size = nUnits * width;
	// VBA converts the character count to a signed Long byte count before clipping.
	if (size < 0 || size > 0x7fffffff) invalid();
	const length = byteLength(s);
	checkStringLength(Math.ceil(length / 2), env.limits);
	return sliceBytes(s, right ? Math.max(0, length - size) : 0, size, env);
}

const requireSliceString = (v: Value): Value => (v.vt === VT.Null ? nullUse() : v);

/** VBA's `Left` function: the first `n` characters. Null gives Null; a negative `n` is error 5. */
export const left = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	sliceEdge(v, n, env, false, 2);
/** VBA's `Left$` function: as {@link left}, but Null raises error 94. */
export const leftS = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(left(v, n, env));
/** VBA's `Right` function: the last `n` characters. Null gives Null; a negative `n` is error 5. */
export const right = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	sliceEdge(v, n, env, true, 2);
/** VBA's `Right$` function: as {@link right}, but Null raises error 94. */
export const rightS = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(right(v, n, env));
/**
 * VBA's `Mid` function: `length` characters (or the rest) from the 1-based `start`. Null gives
 * Null; a `start` less than 1 or a negative `length` raises error 5.
 */
export function mid(v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	return middle(v, start, length, env, 2);
}

function middle(
	v: Value,
	start: Value,
	length: Value | undefined,
	env: VbaEnv,
	width: 1 | 2,
): Value {
	const position = toLng(scalar(start), env);
	const s = stringValue(v, env);
	if (s === undefined) return NULL;
	// MidB validates the start before coercing the optional length. Mid does the reverse.
	if (width === 1 && position < 1) invalid();
	const size = given(length) ? count(length, env) * width : byteLength(s);
	const offset = (position - 1) * width;
	if (offset < 0 || offset > 0x7fffffff || size > 0x7fffffff) invalid();
	checkStringLength(Math.ceil(byteLength(s) / 2), env.limits);
	return sliceBytes(s, offset, size, env);
}
/** VBA's `Mid$` function: as {@link mid}, but Null raises error 94. */
export const midS = (v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(mid(v, start, length, env));

/** Take the first or last n bytes, including a possible unmatched byte. */
export const leftB = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	sliceEdge(v, n, env, false, 1);
export const rightB = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	sliceEdge(v, n, env, true, 1);
export const midB = (v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	middle(v, start, length, env, 1);

export const leftBS = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(leftB(v, n, env));
export const rightBS = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(rightB(v, n, env));
export const midBS = (v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(midB(v, start, length, env));

/**
 * The `Mid(target, start[, length]) = replacement` statement: returns the new target. Replaces at
 * most `length` characters and never changes the target's length.
 */
export function midAssign(
	target: Value,
	start: Value,
	length: Value | undefined,
	replacement: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	return overwrite(target, start, length, replacement, env, 2);
}

export function midBAssign(
	target: Value,
	start: Value,
	length: Value | undefined,
	replacement: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	return overwrite(target, start, length, replacement, env, 1);
}

function overwrite(
	target: Value,
	start: Value,
	length: Value | undefined,
	replacement: Value,
	env: VbaEnv,
	width: 1 | 2,
): Value {
	const s = stringValue(target, env) ?? nullUse();
	const r = stringValue(replacement, env) ?? nullUse();
	const offset = (toLng(scalar(start), env) - 1) * width;
	if (offset < 0 || offset >= byteLength(s)) invalid();
	const requested = given(length) ? count(length, env) * width : byteLength(r);
	const size = Math.min(requested, byteLength(r), byteLength(s) - offset);
	return replaceBytes(s, offset, size, r, env);
}

/** VBA's `LCase` function. Null gives Null. */
export const lCase = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapV(v, env, toLower);
/** VBA's `LCase$` function. Null raises error 94. */
export const lCaseS = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapS(v, env, toLower);
/** VBA's `UCase` function. Null gives Null. */
export const uCase = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapV(v, env, toUpper);
/** VBA's `UCase$` function. Null raises error 94. */
export const uCaseS = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapS(v, env, toUpper);
/** VBA's `Trim` function: removes leading and trailing spaces (only U+0020). Null gives Null. */
export const trim = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapV(v, env, trimBoth);
/** VBA's `Trim$` function. Null raises error 94. */
export const trimS = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapS(v, env, trimBoth);
/** VBA's `LTrim` function: removes leading spaces. Null gives Null. */
export const lTrim = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapV(v, env, trimStart);
/** VBA's `LTrim$` function. Null raises error 94. */
export const lTrimS = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapS(v, env, trimStart);
/** VBA's `RTrim` function: removes trailing spaces. Null gives Null. */
export const rTrim = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapV(v, env, trimEnd);
/** VBA's `RTrim$` function. Null raises error 94. */
export const rTrimS = (v: Value, env: VbaEnv = DEFAULT_ENV): Value => wrapS(v, env, trimEnd);
/** `StrReverse(s)`: a String; Null raises error 94. */
export const strReverse = (v: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	wrapS(v, env, (s) => s.split('').reverse().join(''));

function trimBoth(s: string): string {
	return trimStart(trimEnd(s));
}
function trimStart(s: string): string {
	return s.replace(/^ +/, '');
}
function trimEnd(s: string): string {
	// Walked from the end: a regular expression would retry every inner run of spaces.
	let end = s.length;
	while (end > 0 && s.charCodeAt(end - 1) === 0x20) end--;
	return end === s.length ? s : s.slice(0, end);
}

/** `Space(n)` / `Space$`. */
export function space(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const k = count(n, env);
	checkStringLength(k, env.limits);
	chargeWork(env, k);
	return out(' '.repeat(k));
}

/** Excel coerces the Long count before handling a Null character in the Variant form. */
export function string(n: Value, ch: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const k = toLng(scalar(n), env);
	const c = scalar(ch);
	if (c.vt === 1) return NULL;
	if (k < 0) invalid();
	return repeatString(k, c, env);
}

/** VBA's `String$` function: a Null character raises error 94 rather than returning Null. */
export function stringS(n: Value, ch: Value, env: VbaEnv = DEFAULT_ENV): Value {
	return repeatString(count(n, env), scalar(ch), env);
}

function repeatString(k: number, c: Value, env: VbaEnv): Value {
	let unit: string;
	if (c.vt === 8) {
		if (c.v === '') invalid();
		unit = c.v[0] as string;
	} else {
		// Excel coerces the character code to a signed Integer, then uses its low ANSI byte.
		const b = toInt(c, env) & 0xff;
		unit = isDbcs(env.locale.ansiCodePage)
			? String.fromCharCode(dbcsTable(env.locale.ansiCodePage, env).decode[b]!)
			: ansiChar(b, env.locale.ansiCodePage);
	}
	checkStringLength(k, env.limits);
	chargeWork(env, k);
	return out(unit.repeat(k));
}

/** `Asc(s)`: the ANSI code of the first character (error 5 for ""). */
export function asc(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const s = str(v, env) ?? nullUse();
	if (s === '') invalid();
	const code = isDbcs(env.locale.ansiCodePage)
		? dbcsTable(env.locale.ansiCodePage, env).encode[s.charCodeAt(0)]!
		: ansiCode(s.charCodeAt(0), env.locale.ansiCodePage);
	return vInt(code > 32767 ? code - 65536 : code);
}

/** `AscW(s)`: the first UTF-16 code unit, as a signed Integer. */
export function ascW(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const s = str(v, env) ?? nullUse();
	if (s === '') invalid();
	const u = s.charCodeAt(0);
	return vInt(u > 32_767 ? u - 65_536 : u);
}

/** `AscB(s)`: the first byte of the UTF-16LE form. */
export function ascB(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const s = stringValue(v, env) ?? nullUse();
	if (byteLength(s) === 0) invalid();
	return vByte(byteAt(s, 0));
}

/** `Chr(n)` / `Chr$`: a single byte, or a signed/unsigned DBCS character code. */
export function chr(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const code = toLng(scalar(n), env);
	if (isDbcs(env.locale.ansiCodePage)) {
		if (code < -32768 || code > 65535) invalid();
		const key = code & 0xffff;
		if (key > 255 && !isLead(key >> 8, env.locale.ansiCodePage)) invalid();
		return vStr(String.fromCharCode(dbcsTable(env.locale.ansiCodePage, env).decode[key]!));
	}
	if (code < 0 || code > 255) invalid();
	return vStr(ansiChar(code, env.locale.ansiCodePage));
}

/** `ChrW(n)` / `ChrW$`: a UTF-16 code unit, -32768..65535. */
export function chrW(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const code = toLng(scalar(n), env);
	if (code < -32_768 || code > 65_535) invalid();
	return vStr(String.fromCharCode(code < 0 ? code + 65_536 : code));
}

/** `ChrB(n)`: a one-byte string. */
export function chrB(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const code = toLng(scalar(n), env);
	if (code < 0 || code > 255) throw new VbaRuntimeError(6);
	checkStringLength(1, env.limits);
	return binaryString('', code);
}
