// StrConv and the String <-> Byte() conversions ([MS-VBAL] 5.5.1.2.6, 6.1.2.11).
import { assignArray } from './array-build';
import { byteAt, byteLength, fromByteArray, packBytes } from './binary-string';
import { scalar, toLng, toStr } from './coerce';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { DEFAULT_ENV, chargeWork, pollWork, type VbaEnv } from './env';
import { ansiChar, ansiCode, ansiRoundTrip } from './ansi';
import { toLower, toProper, toUpper } from './text-case';
import { NULL, VT, vArr, type VStr, vStr, type Value } from './value';

/** A string's UTF-16LE bytes as a zero-based Byte() array (`b = s` for a Byte array). */
export function strToBytes(s: string | VStr, env: VbaEnv = DEFAULT_ENV): Value {
	return vArr(assignArray(VT.Byte, typeof s === 'string' ? vStr(s) : s, env));
}

/** The complete UTF-16 units of a Byte array. Use letAs(VT.String, v) for its full byte sequence. */
export function bytesOf(v: Value): string {
	if (v.vt !== VT.Array) throw new VbaRuntimeError(13);
	return fromByteArray(v, DEFAULT_ENV).v;
}

/**
 * `StrConv(s, conversion)`: vbUpperCase 1, vbLowerCase 2, vbProperCase 3, vbUnicode 64 (ANSI bytes
 * to text), vbFromUnicode 128 (text to packed ANSI bytes). The East Asian width and
 * kana conversions (4, 8, 16, 32) raise error 5, as they do outside those locales.
 */
export function strConv(s: Value, conversion: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const mode = toLng(scalar(conversion), env);
	const v = scalar(s);
	if (v.vt === 8192 && (v.v.elemVt !== VT.Byte || v.v.bounds.length > 1)) {
		throw new VbaRuntimeError(13);
	}
	// Under the supported single-byte ANSI modes, casing cannot be combined with byte conversion.
	if (mode !== 0 && mode !== 1 && mode !== 2 && mode !== 3 && mode !== 64 && mode !== 128) {
		throw new VbaRuntimeError(5);
	}
	if (v.vt === VT.Null) return NULL;
	const source =
		v.vt === VT.Array ? fromByteArray(v, env) : v.vt === VT.String ? v : vStr(toStr(v, env));
	const text = source.v;
	const page = env.locale.ansiCodePage;
	if (mode === 128) return packBytes(text.length, (i) => ansiCode(text.charCodeAt(i), page), env);
	if (mode === 64) {
		const size = byteLength(source);
		checkStringLength(size, env.limits);
		chargeWork(env, size);
		let decoded = '';
		for (let i = 0; i < size; i++) {
			if (i % 4096 === 0) pollWork(env);
			decoded += ansiChar(byteAt(source, i), page);
		}
		return vStr(decoded);
	}
	if (mode === 0 && source.tailByte !== undefined) {
		checkStringLength(text.length + 1, env.limits);
		return vStr(text + String.fromCharCode(source.tailByte));
	}
	checkStringLength(text.length, env.limits);
	chargeWork(env, text.length);
	// The case conversions work on the ANSI form of the text, as Office's do (StrConv("A", vbUpperCase)
	// is "A"), and never change its length.
	const caseMode = mode & 3;
	let out = caseMode === 0 ? text : ansiRoundTrip(text, page);
	if (caseMode === 1) out = toUpper(out);
	else if (caseMode === 2) out = toLower(out);
	else if (caseMode === 3) out = toProper(out);
	return vStr(out);
}
