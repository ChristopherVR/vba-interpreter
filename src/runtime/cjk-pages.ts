// Windows Chinese/Korean DBCS pages. Native web decoders provide the common
// repertoire. Their extensions vary by engine; reconstruct Windows-only zones
// arithmetically and check the final mapping before exposing it.
import { cjkBestFits } from './cjk-bestfit';
import type { DbcsTable } from './dbcs';
import { pollWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';

type Page = 936 | 949 | 950;
const labels = { 936: 'gbk', 949: 'euc-kr', 950: 'big5' };
const expected = { 936: 0x12a7ee72, 949: 0xc52a292b, 950: 0x9fb0ad38 };

function decoderFor(page: Page) {
	try {
		return new TextDecoder(labels[page]);
	} catch {
		throw new VbaRuntimeError(5);
	}
}

function privateRange(data: Uint16Array, start: number, end: number, first: number): void {
	for (let i = start; i <= end; i++) data[i] = first + i - start;
}

// GBK and GB18030 decoders assign standard characters to some Windows PUA slots.
function gbk(data: Uint16Array): void {
	data[0xa2e3] = 0xe76c;
	data[0xa3a0] = 0xe5e5;
	privateRange(data, 0xa6d9, 0xa6df, 0xe78d);
	privateRange(data, 0xa6ec, 0xa6ed, 0xe794);
	data[0xa6f3] = 0xe796;
	data[0xa8bc] = 0xe7c7;
	data[0xa8bf] = 0xe7c8;
	privateRange(data, 0xa989, 0xa995, 0xe7e7);
	privateRange(data, 0xfe50, 0xfe7e, 0xe815);
	privateRange(data, 0xfe80, 0xfea0, 0xe844);
}

// Big5 user-defined rows run in order FA..FE, 8E..A0, 81..8D, C6A1..C8FE.
function big5(data: Uint16Array): void {
	let next = 0xe000;
	function rows(lo: number, hi: number): void {
		for (let lead = lo; lead <= hi; lead++) {
			const base = lead << 8;
			if (lead !== 0xc6) {
				privateRange(data, base + 0x40, base + 0x7e, next);
				next += 63;
			}
			privateRange(data, base + 0xa1, base + 0xfe, next);
			next += 94;
		}
	}
	rows(0xfa, 0xfe);
	rows(0x8e, 0xa0);
	rows(0x81, 0x8d);
	rows(0xc6, 0xc8);
	data.fill(63, 0xa3c0, 0xa3e1);
	data[0xf9fe] = 0x2593;
}

// Some EUC-KR decoders implement only the 2,350 KS X 1001 syllables.
// Windows extends that block with the other 8,822, in Unicode order.
function korean(data: Uint16Array, env: VbaEnv): void {
	data[0xa2e6] = 0x20ac;
	data[0xa2e7] = 0xae;
	privateRange(data, 0xc9a1, 0xc9fe, 0xe000);
	privateRange(data, 0xfea1, 0xfefe, 0xe05e);
	let standard = 0xb0a1;
	let syllable = 0xac00;
	for (let lead = 0x81; lead <= 0xc6; lead++) {
		pollWork(env);
		const last = lead === 0xc6 ? 0x52 : lead <= 0xa0 ? 0xfe : 0xa0;
		for (let trail = 0x41; trail <= last; trail++) {
			if ((trail > 0x5a && trail < 0x61) || (trail > 0x7a && trail < 0x81)) continue;
			while (standard <= 0xc8fe && data[standard] === syllable) {
				standard += (standard & 255) === 0xfe ? 0xa3 : 1;
				syllable++;
			}
			data[(lead << 8) | trail] = syllable++;
		}
	}
}

export function buildCjkPage(
	page: Page,
	env: VbaEnv,
	decoder: Pick<ReturnType<typeof decoderFor>, 'decode'> = decoderFor(page),
): DbcsTable {
	const decode = new Uint16Array(65536).fill(63);
	const encode = new Uint16Array(65536).fill(63);
	for (let i = 0; i < 128; i++) decode[i] = i;
	decode[128] = page === 936 ? 0x20ac : 128;
	decode[255] = page === 936 ? 0xf8f5 : page === 949 ? 0xf8f7 : 0xf8f8;
	const bytes = new Uint8Array(2);
	for (let lead = page === 949 ? 0xa1 : 0x81; lead <= 0xfe; lead++) {
		pollWork(env);
		bytes[0] = lead;
		for (let trail = page === 949 ? 0xa1 : 0x40; trail <= 0xfe; trail++) {
			if (trail === 0x7f || (page === 950 && trail >= 0x80 && trail < 0xa1)) continue;
			bytes[1] = trail;
			const text = decoder.decode(bytes);
			if (text.length === 1 && text.charCodeAt(0) !== 0xfffd)
				decode[(lead << 8) | trail] = text.charCodeAt(0);
		}
	}
	if (page === 936) gbk(decode);
	else if (page === 950) big5(decode);
	else korean(decode, env);
	let fingerprint = 0x811c9dc5;
	for (let code = 0; code < 65536; code++) {
		if (code % 4096 === 0) pollWork(env);
		const unit = decode[code]!;
		fingerprint = Math.imul(fingerprint ^ unit, 0x1000193);
		if (unit !== 63 && encode[unit] === 63) encode[unit] = code;
	}
	if (fingerprint >>> 0 !== expected[page]) throw new VbaRuntimeError(5);
	if (page === 950) {
		// Windows prefers the later mapping for these six duplicates.
		for (const code of [0xf9f9, 0xf9e9, 0xf9eb, 0xf9ea, 0xa451, 0xa4ca])
			encode[decode[code]!] = code;
	}
	cjkBestFits(encode, page);
	return { page, encode, decode };
}
