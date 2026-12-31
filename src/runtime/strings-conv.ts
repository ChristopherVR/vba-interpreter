// StrConv and the String <-> Byte() conversions ([MS-VBAL] 5.5.1.2.6, 6.1.2.11).
import { assignArray } from './array-build';
import { byteAt, byteLength, fromByteArray, packBytes } from './binary-string';
import { scalar, toLng, toStr } from './coerce';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { DEFAULT_ENV, chargeWork, pollWork, type VbaEnv } from './env';
import { ansiChar, ansiCode, ansiRoundTrip } from './ansi';
import { toLower, toProper, toUpper } from './text-case';
import { decodeDbcs, encodeDbcs, dbcsTable, isDbcs } from './dbcs';
import { eastAsianText } from './japanese-text';
import type { WindowsCodePage } from './locale';
import { given, NULL, VT, vArr, type VStr, vStr, type Value } from './value';

/** A string's UTF-16LE bytes as a zero-based Byte() array (`b = s` for a Byte array). */
export function strToBytes(s: string | VStr, env: VbaEnv = DEFAULT_ENV): Value {
	return vArr(assignArray(VT.Byte, typeof s === 'string' ? vStr(s) : s, env));
}

/** The complete UTF-16 units of a Byte array. Use letAs(VT.String, v) for its full byte sequence. */
export function bytesOf(v: Value): string {
	if (v.vt !== VT.Array) throw new VbaRuntimeError(13);
	return fromByteArray(v, DEFAULT_ENV).v;
}

// Explicitly supported Windows LCIDs. Locale overrides last for this call alone.
function codePage(localeID: Value | undefined, env: VbaEnv): WindowsCodePage {
	const id = given(localeID) ? toLng(scalar(localeID), env) : 0;
	switch (id) {
		case 0:
		case 0x400:
		case 0x800:
			return env.locale.ansiCodePage ?? 1252;
		case 0x04:
		case 0x804: // Chinese (mainland)
		case 0x1004: // Chinese (Singapore)
			return 936;
		case 0x404: // Chinese (Taiwan)
		case 0xc04: // Chinese (Hong Kong)
		case 0x1404: // Chinese (Macao)
			return 950;
		case 0x12:
		case 0x412: // Korean
			return 949;
		case 0x11:
		case 0x411: // Japanese
			return 932;
		case 0x415: // Polish
		case 0x405: // Czech
		case 0x40e: // Hungarian
		case 0x41b: // Slovak
			return 1250;
		case 0x419: // Russian
		case 0x422: // Ukrainian
		case 0x402: // Bulgarian
			return 1251;
		case 0x409: // US English
		case 0x809: // UK English
		case 0xc09: // Australian English
		case 0x407: // German
		case 0x40c: // French
		case 0x413: // Dutch (Netherlands)
		case 0x813: // Dutch (Belgium)
			return 1252;
		default:
			throw new VbaRuntimeError(5);
	}
}

/** Legacy two-argument conversion with the environment in third place. */
export function strConv(s: Value, conversion: Value, env?: VbaEnv): Value;
/**
 * `StrConv(s, conversion, [LocaleID])`: case (1, 2, 3), vbUnicode (64) and
 * vbFromUnicode (128). East Asian locales support width (4, 8). Japanese
 * also supports kana (16, 32). A locale override does not change the session.
 */
export function strConv(s: Value, conversion: Value, localeID?: Value, env?: VbaEnv): Value;
export function strConv(
	s: Value,
	conversion: Value,
	third?: Value | VbaEnv,
	fourth?: VbaEnv,
): Value {
	const env = third && !('vt' in third) ? third : (fourth ?? DEFAULT_ENV);
	const localeID = third && 'vt' in third ? third : undefined;
	const mode = toLng(scalar(conversion), env);
	const v = scalar(s);
	if (v.vt === 8192 && (v.v.elemVt !== VT.Byte || v.v.bounds.length > 1)) {
		throw new VbaRuntimeError(13);
	}
	const page = codePage(localeID, env);
	// Mutually exclusive width and script flags. Byte conversions stand alone.
	if (
		mode !== 64 &&
		mode !== 128 &&
		(mode < 0 ||
			mode > (page === 932 ? 63 : isDbcs(page) ? 15 : 3) ||
			(mode & 12) === 12 ||
			(mode & 48) === 48)
	)
		throw new VbaRuntimeError(5);
	if (v.vt === VT.Null) return NULL;
	if (v.vt === VT.Error) throw new VbaRuntimeError(13);
	const source =
		v.vt === VT.Array ? fromByteArray(v, env) : v.vt === VT.String ? v : vStr(toStr(v, env));
	const text = source.v;
	if (mode === 0) {
		checkStringLength(text.length + (source.tailByte === undefined ? 0 : 1), env.limits);
		chargeWork(env, text.length);
		return source.tailByte === undefined
			? vStr(text)
			: vStr(text + String.fromCharCode(source.tailByte));
	}
	if (isDbcs(page)) {
		const table = dbcsTable(page, env);
		if (mode === 128) return encodeDbcs(text, table, env);
		if (mode === 64) return vStr(decodeDbcs(source, table, env));
		checkStringLength(text.length, env.limits);
		chargeWork(env, text.length);
		return vStr(eastAsianText(text, mode, table, env));
	}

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

	checkStringLength(text.length, env.limits);
	chargeWork(env, text.length);
	// The case conversions work on the ANSI form of the text, as Office's do (StrConv("A", vbUpperCase)
	// is "A"), and never change its length.
	const caseMode = mode & 3;
	let out = ansiRoundTrip(text, page);
	if (caseMode === 1) out = toUpper(out);
	else if (caseMode === 2) out = toLower(out);
	else if (caseMode === 3) out = toProper(out);
	return vStr(out);
}
