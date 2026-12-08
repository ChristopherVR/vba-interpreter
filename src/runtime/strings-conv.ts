// StrConv and the String <-> Byte() conversions ([MS-VBAL] 5.5.1.2.6, 6.1.2.11).
import { VbaArray } from './array';
import { bytesToStr } from './arith';
import { scalar, toLng, toStr } from './coerce';
import { VbaRuntimeError } from './errors';
import { checkArraySize, checkStringLength } from './limits';
import { DEFAULT_ENV, chargeWork, type VbaEnv } from './env';
import { ansiChar, ansiCode, ansiRoundTrip } from './ansi';
import { toLower, toProper, toUpper } from './text-case';
import { NULL, VT, vArr, vByte, vStr, type Value } from './value';

/** A string's UTF-16LE bytes as a zero-based Byte() array (`b = s` for a Byte array). */
export function strToBytes(s: string, env: VbaEnv = DEFAULT_ENV): Value {
	checkArraySize(s.length * 2, 1, env.limits);
	const a = new VbaArray(VT.Byte, [], { env });
	a.bounds = [{ lo: 0, hi: s.length * 2 - 1 }];
	const data: Value[] = [];
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		data.push(vByte(u & 0xff), vByte(u >> 8));
	}
	a.data = data;
	return vArr(a);
}

/** The string a Byte() array holds (`s = b`). */
export function bytesOf(v: Value): string {
	if (v.vt !== 8192 || v.v.elemVt !== VT.Byte) throw new VbaRuntimeError(13);
	return bytesToStr(v.v.values().map((b) => (b as { v: number }).v));
}

/**
 * `StrConv(s, conversion)`: vbUpperCase 1, vbLowerCase 2, vbProperCase 3, vbUnicode 64 (ANSI bytes
 * to text), vbFromUnicode 128 (text to ANSI bytes, two per character). The East Asian width and
 * kana conversions (4, 8, 16, 32) raise error 5, as they do outside those locales.
 */
export function strConv(s: Value, conversion: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const v = scalar(s);
	if (v.vt === 1) return NULL;
	let mode: number | undefined;
	if (v.vt === 8192 && v.v.elemVt === VT.Byte) {
		mode = toLng(scalar(conversion), env);
		if (mode & 64) {
			if (v.v.bounds.length > 1) throw new VbaRuntimeError(13);
			if (mode !== 64) throw new VbaRuntimeError(5);
			// A typed Byte() supplies its exact ANSI byte count, including any terminal zero.
			const bytes = v.v.values();
			checkStringLength(bytes.length, env.limits);
			chargeWork(env, bytes.length);
			let decoded = '';
			for (const byte of bytes) {
				if (byte.vt !== VT.Byte) throw new VbaRuntimeError(13);
				decoded += ansiChar(byte.v);
			}
			return vStr(decoded);
		}
	}
	const text = v.vt === 8192 ? bytesOf(v) : toStr(v, env);
	chargeWork(env, text.length);
	mode ??= toLng(scalar(conversion), env);
	// The case conversions work on the ANSI form of the text, as Office's do (StrConv("Ā", vbUpperCase)
	// is "A"), and never change its length.
	const caseMode = mode & 3;
	let out = caseMode === 0 ? text : ansiRoundTrip(text);
	if (caseMode === 1) out = toUpper(out);
	else if (caseMode === 2) out = toLower(out);
	else if (caseMode === 3) out = toProper(out);
	if (mode & (4 | 8 | 16 | 32)) throw new VbaRuntimeError(5);
	if ((mode & 64) !== 0 && (mode & 128) !== 0) throw new VbaRuntimeError(5);
	if (mode & 128) {
		const bytes: number[] = [];
		for (let i = 0; i < out.length; i++) bytes.push(ansiCode(out.charCodeAt(i)));
		let packed = '';
		for (let i = 0; i < bytes.length; i += 2)
			packed += String.fromCharCode((bytes[i] ?? 0) | ((bytes[i + 1] ?? 0) << 8));
		out = packed;
	} else if (mode & 64) {
		let unpacked = '';
		for (let i = 0; i < out.length; i++) {
			const u = out.charCodeAt(i);
			// A packed string of odd byte length cannot be held in UTF-16: its last unit carries a
			// zero high byte, which is dropped here.
			unpacked +=
				ansiChar(u & 0xff) + (i === out.length - 1 && u >> 8 === 0 ? '' : ansiChar(u >> 8));
		}
		checkStringLength(unpacked.length, env.limits);
		out = unpacked;
	}
	if (mode & ~(3 | 4 | 8 | 16 | 32 | 64 | 128 | 256 | 512)) throw new VbaRuntimeError(5);
	return vStr(out);
}
