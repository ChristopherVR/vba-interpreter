// VBA.Strings, part 1 ([MS-VBAL] 6.1.2.11): length, slicing, case, trimming, padding and
// character codes. Each Variant function returns Null for a Null string argument; its `$` twin
// (suffix `S`) returns a String and raises error 94 instead.
import { encodeRecord } from './files/binary';
import { scalar, toInt, toLng, toStr } from './coerce';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { ansiChar, ansiCode } from './ansi';
import { toLower, toUpper } from './text-case';
import { udtMemoryBytes } from './udt-memory';
import { EMPTY_STR, NULL, VT, vInt, vLng, vStr, type Value, given } from './value';

const invalid = (): never => {
	throw new VbaRuntimeError(5);
};
const nullUse = (): never => {
	throw new VbaRuntimeError(94);
};

/** A string argument: Null gives `undefined` (the caller returns Null or raises 94). */
function str(v: Value, env: VbaEnv): string | undefined {
	v = scalar(v);
	return v.vt === 1 ? undefined : toStr(v, env);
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
	if (v.vt === 36) return vLng(encodeRecord(v, { variant: false }, false).length);
	const s = str(v, env);
	return s === undefined ? NULL : vLng(s.length);
}

/** `LenB(s)`: UTF-16 string size or the padded in-memory size of a UDT. */
export function lenB(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	if (v.vt === 36) return vLng(udtMemoryBytes(v.v, env));
	const s = str(v, env);
	return s === undefined ? NULL : vLng(s.length * 2);
}

/** The storage size `Len` reports for a variable of a declared non-Variant type. */
export function lenOfType(vt: number): Value {
	const sizes: Record<number, number> = { 2: 2, 3: 4, 4: 4, 5: 8, 6: 8, 7: 8, 11: 2, 17: 1, 20: 8 };
	const size = sizes[vt];
	if (size === undefined) throw new VbaRuntimeError(13);
	return vLng(size);
}

function midOf(s: string, start: Value, length: Value | undefined, env: VbaEnv): string {
	const st = toLng(scalar(start), env);
	if (st < 1) invalid();
	if (!given(length)) return s.slice(st - 1);
	return s.slice(st - 1, st - 1 + count(length, env));
}

/** Byte positions of the UTF-16LE form, kept to whole characters. */
const halve = (n: Value, env: VbaEnv): Value => vLng(Math.floor(count(n, env) / 2));
const midBStart = (start: Value, env: VbaEnv): Value => {
	const st = toLng(scalar(start), env);
	if (st < 1) invalid();
	return vLng(Math.floor((st - 1) / 2) + 1);
};

function substringSource(v: Value): Value {
	const source = scalar(v);
	if (source.vt === VT.Error) throw new VbaRuntimeError(13);
	return source;
}

/** The Long argument is coerced before the text, but range validation follows it. */
function sliceEdge(
	v: Value,
	n: Value,
	env: VbaEnv,
	slice: (text: string, size: number) => string,
): Value {
	const size = toLng(scalar(n), env);
	return wrapV(substringSource(v), env, (text) => {
		if (size < 0) invalid();
		return slice(text, size);
	});
}

const takeLeft = (text: string, size: number): string => text.slice(0, size);
const takeRight = (text: string, size: number): string => (size === 0 ? '' : text.slice(-size));
const requireSliceString = (v: Value): Value => (v.vt === VT.Null ? nullUse() : v);

/** VBA's `Left` function: the first `n` characters. Null gives Null; a negative `n` is error 5. */
export const left = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	sliceEdge(v, n, env, takeLeft);
/** VBA's `Left$` function: as {@link left}, but Null raises error 94. */
export const leftS = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(left(v, n, env));
/** VBA's `Right` function: the last `n` characters. Null gives Null; a negative `n` is error 5. */
export const right = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	sliceEdge(v, n, env, takeRight);
/** VBA's `Right$` function: as {@link right}, but Null raises error 94. */
export const rightS = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(right(v, n, env));
/**
 * VBA's `Mid` function: `length` characters (or the rest) from the 1-based `start`. Null gives
 * Null; a `start` less than 1 or a negative `length` raises error 5.
 */
export function mid(v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const position = toLng(scalar(start), env);
	return wrapV(substringSource(v), env, (text) => {
		const size = given(length) ? count(length, env) : undefined;
		if (position < 1) invalid();
		const offset = position - 1;
		return text.slice(offset, size === undefined ? undefined : offset + size);
	});
}
/** VBA's `Mid$` function: as {@link mid}, but Null raises error 94. */
export const midS = (v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	requireSliceString(mid(v, start, length, env));

/**
 * VBA's `LeftB` function: the first `n` bytes of the UTF-16LE form, rounded down to whole
 * characters. Null gives Null.
 */
export const leftB = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	wrapV(v, env, (s) => takeLeft(s, Math.floor(count(n, env) / 2)));
/** VBA's `RightB` function: the last `n` bytes, rounded down to whole characters. */
export const rightB = (v: Value, n: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	wrapV(v, env, (s) => takeRight(s, Math.floor(count(n, env) / 2)));
/** VBA's `MidB` function: `Mid` on byte positions, kept to whole characters. */
export const midB = (v: Value, start: Value, length?: Value, env: VbaEnv = DEFAULT_ENV): Value =>
	wrapV(v, env, (s) =>
		midOf(s, midBStart(start, env), given(length) ? halve(length, env) : undefined, env),
	);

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
	const s = str(target, env) ?? nullUse();
	const r = str(replacement, env) ?? nullUse();
	const st = toLng(scalar(start), env);
	if (st < 1 || st > s.length) invalid();
	let n = given(length) ? count(length, env) : r.length;
	n = Math.min(n, r.length, s.length - st + 1);
	return out(s.slice(0, st - 1) + r.slice(0, n) + s.slice(st - 1 + n));
}

/** `MidB(target, start[, length]) = replacement`, using 1-based UTF-16LE byte offsets. */
export function midBAssign(
	target: Value,
	start: Value,
	length: Value | undefined,
	replacement: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	const s = str(target, env) ?? nullUse();
	const r = str(replacement, env) ?? nullUse();
	const offset = toLng(scalar(start), env) - 1;
	if (offset < 0 || offset >= s.length * 2) invalid();
	const size = Math.min(
		given(length) ? count(length, env) : r.length * 2,
		r.length * 2,
		s.length * 2 - offset,
	);
	checkStringLength(s.length, env.limits);
	if (size === 0) return out(s);
	chargeWork(env, s.length + size);
	const end = offset + size;
	const firstUnit = Math.floor(offset / 2);
	const lastUnit = Math.ceil(end / 2);
	if (offset % 2 === 0 && size % 2 === 0)
		return out(s.slice(0, firstUnit) + r.slice(0, size / 2) + s.slice(lastUnit));

	// Preserve the other half of a UTF-16 code unit when only one of its bytes is replaced.
	const byte = (position: number): number => {
		const i = position - offset;
		const inReplacement = i >= 0 && i < size;
		const index = inReplacement ? i : position;
		const source = inReplacement ? r : s;
		return (source.charCodeAt(Math.floor(index / 2)) >>> ((index % 2) * 8)) & 0xff;
	};
	let edited = '';
	for (let i = firstUnit * 2; i < lastUnit * 2; i += 2)
		edited += String.fromCharCode(byte(i) | (byte(i + 1) << 8));
	return out(s.slice(0, firstUnit) + edited + s.slice(lastUnit));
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
	return s.replace(/^ +| +$/g, '');
}
function trimStart(s: string): string {
	return s.replace(/^ +/, '');
}
function trimEnd(s: string): string {
	return s.replace(/ +$/, '');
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
		unit = ansiChar(toInt(c, env) & 0xff);
	}
	checkStringLength(k, env.limits);
	chargeWork(env, k);
	return out(unit.repeat(k));
}

/** `Asc(s)`: the ANSI code of the first character (error 5 for ""). */
export function asc(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const s = str(v, env) ?? nullUse();
	if (s === '') invalid();
	return vInt(ansiCode(s.charCodeAt(0)));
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
	const s = str(v, env) ?? nullUse();
	if (s === '') invalid();
	return vInt(s.charCodeAt(0) & 0xff);
}

/** `Chr(n)` / `Chr$`: an ANSI code 0..255 (error 5 otherwise). */
export function chr(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const code = toLng(scalar(n), env);
	if (code < 0 || code > 255) invalid();
	return vStr(ansiChar(code));
}

/** `ChrW(n)` / `ChrW$`: a UTF-16 code unit, -32768..65535. */
export function chrW(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const code = toLng(scalar(n), env);
	if (code < -32_768 || code > 65_535) invalid();
	return vStr(String.fromCharCode(code < 0 ? code + 65_536 : code));
}

/** `ChrB(n)`: one byte, which this runtime keeps as the character of that code. */
export function chrB(n: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const code = toLng(scalar(n), env);
	if (code < 0 || code > 255) throw new VbaRuntimeError(6);
	return vStr(String.fromCharCode(code));
}
