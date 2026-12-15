// Windows-932 for Japanese text. A code is one byte or lead << 8 | trail.
// The WHATWG Shift_JIS decoder supplies the 9,604 assigned double-byte pairs.
// Single bytes, duplicate selection, best fits and malformed input follow Windows NLS.
import { binaryString, byteAt, byteLength } from './binary-string';
import { chargeWork, pollWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import type { VStr } from './value';

export interface JapanesePage {
	readonly encode: Uint16Array;
	readonly decode: Uint16Array;
}

let cached: JapanesePage | undefined;

function decoder932() {
	try {
		return new TextDecoder('shift_jis');
	} catch {
		throw new VbaRuntimeError(5);
	}
}

/** Build both lookups once, on demand. A cancelled build publishes no partial table. */
export function japanesePage(env: VbaEnv): JapanesePage {
	return (cached ??= buildJapanesePage(env));
}

export function buildJapanesePage(
	env: VbaEnv,
	decoder: Pick<ReturnType<typeof decoder932>, 'decode'> = decoder932(),
): JapanesePage {
	const encode = new Uint16Array(65536).fill(63);
	const decode = new Uint16Array(65536).fill(0x30fb);
	function pair(code: number, unit: number): void {
		decode[code] = unit;
		// Prefer the earliest mapping, except for the NEC-selected IBM extensions
		// ED40..EEFC, where Windows emits their original FA40..FC4B codes.
		const old = encode[unit]!;
		if (old === 63 || (old >= 0xed40 && old <= 0xeefc)) encode[unit] = code;
	}
	for (let i = 0; i <= 0x80; i++) pair(i, i);
	pair(0xa0, 0xf8f0);
	for (let i = 0xa1; i <= 0xdf; i++) pair(i, i + 0xfec0);
	for (let i = 0xfd; i <= 0xff; i++) pair(i, i + 0xf7f4);
	const bytes = new Uint8Array(2);
	let fingerprint = 0x811c9dc5;
	for (let lead = 0x81; lead <= 0xfc; lead++) {
		if (!isLead(lead)) continue;
		pollWork(env);
		bytes[0] = lead;
		for (let trail = 0x40; trail <= 0xfc; trail++) {
			if (trail === 0x7f) continue;
			bytes[1] = trail;
			const decoded = decoder.decode(bytes);
			const unit = decoded.length === 1 ? decoded.charCodeAt(0) : 0xfffd;
			fingerprint = Math.imul(fingerprint ^ unit, 0x1000193);
			if (unit !== 0xfffd) pair((lead << 8) | trail, unit);
		}
	}
	// Refuse a partial or incompatible host decoder, including missing private use mappings.
	if (fingerprint >>> 0 !== 0x91d49885) throw new VbaRuntimeError(5);
	bestFits(encode);
	return { encode, decode };
}

export const isLead = (byte: number) =>
	(byte >= 0x81 && byte <= 0x9f) || (byte >= 0xe0 && byte <= 0xfc);

function bestFits(encode: Uint16Array): void {
	// WideCharToMultiByte(932, 0, ...), unmappable units other than '?'.
	const source = '¡¢£¥¦©ª«¬\u00ad®¯²³µ·¸¹º»ゔ\u3099\u309a';
	const targets = '!￠￡\\|ca≪￢-R￣23μ・，1o≫ヴ゛゜';
	for (let i = 0; i < source.length; i++)
		encode[source.charCodeAt(i)] = encode[targets.charCodeAt(i)]!;
	const latin = 'AAAAAAACEEEEIIIIDNOOOOO?OUUUUYTsaaaaaaaceeeeiiiidnooooo?ouuuuyty';
	for (let i = 0; i < latin.length; i++)
		if (latin[i] !== '?') encode[0xc0 + i] = latin.charCodeAt(i);
}

export function encodeJapanese(text: string, page: JapanesePage, env: VbaEnv): VStr {
	checkStringLength(text.length, env.limits);
	chargeWork(env, text.length);
	let result = '';
	let pending: number | undefined;
	function append(b: number): void {
		if (pending === undefined) pending = b;
		else {
			result += String.fromCharCode(pending | (b << 8));
			pending = undefined;
		}
	}
	eachJapaneseByte(text, page, env, append);
	return binaryString(result, pending);
}

export function eachJapaneseByte(
	text: string,
	page: JapanesePage,
	env: VbaEnv,
	append: (byte: number) => void,
): void {
	for (let i = 0; i < text.length; i++) {
		if (i % 4096 === 0) pollWork(env);
		const code = page.encode[text.charCodeAt(i)]!;
		if (code > 255) append(code >> 8);
		append(code & 255);
	}
}

export function decodeJapanese(source: VStr | Uint8Array, page: JapanesePage, env: VbaEnv): string {
	const size = 'vt' in source ? byteLength(source) : source.length;
	const at = (i: number) => ('vt' in source ? byteAt(source, i) : source[i]!);
	chargeWork(env, size);
	let result = '';
	for (let i = 0; i < size; i++) {
		if (result.length % 4096 === 0) pollWork(env);
		let code = at(i);
		if (isLead(code) && i + 1 < size) {
			const next = at(i + 1);
			// Invalid pairs consume both bytes, except before NUL or at end of input.
			if (next !== 0) {
				code = (code << 8) | next;
				i++;
			}
		}
		checkStringLength(result.length + 1, env.limits);
		result += String.fromCharCode(page.decode[code]!);
	}
	return result;
}
