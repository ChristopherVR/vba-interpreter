import { createHash } from 'node:crypto';
import { expect, it, describe } from 'vitest';
import { buildCjkPage } from './cjk-pages';
import { dbcsTable, decodeDbcs } from './dbcs';
import { binaryString } from './binary-string';
import { DEFAULT_ENV, makeEnv } from './env';
import {
	decodeAnsi,
	encodeAnsi,
	makeLocale,
	asc,
	chr,
	makeLimits,
	vInt,
	vLng,
	vStr,
	strConv,
} from './index';

// Windows NT 10.0.26300. For every 16-bit unit in order, capture
// WideCharToMultiByte(cp, 0, &unit, 1, bytes, 2, NULL, NULL). Store one byte
// or lead*256 + trail as a little-endian unsigned 16-bit integer. For decoding
// use MultiByteToWideChar(cp, 0, bytes, n, units, 2) on bytes 00..FF followed
// by pairs 0100..FFFF, recording a single decoded unit or zero for a pair of
// units. Hash the raw words directly, avoiding Unicode replacement of D800..DFFF.
const fixtures = [
	{
		cp: 936,
		encoding: '7e997e3bcc8b163d9751daddb20f5d2e3591cdbea110d1189cb2f0ef2ebe0492',
		decoding: '2aabe9da2f967534f536786d2ab06dc16d05dd06cbdf13597d5040365e6030ad',
		character: '简',
		code: 0xbcf2,
	},
	{
		cp: 949,
		encoding: '7fe9690695d1ff66682a9cb5aa4b7d12c308100e84fd6ab2a3547b71fdc79435',
		decoding: '3d528c6e8a63cca9320b270a46a1f3980ac9d93c13f4e22b27bf551d17c8b225',
		character: '한',
		code: 0xc7d1,
	},
	{
		cp: 950,
		encoding: 'c2288aa3a859a18ad1a81c0a87adfd18a819027fa1d025dbf79eb11c6d4ca571',
		decoding: '499e05b93611681f5022906781612d9061653c3233c8c906aa094b283806dfb5',
		character: '繁',
		code: 0xc163,
	},
] as const;
function digest(data: Uint16Array): string {
	const bytes = Buffer.alloc(data.length * 2);
	for (let i = 0; i < data.length; i++) bytes.writeUInt16LE(data[i]!, i * 2);
	return createHash('sha256').update(bytes).digest('hex');
}

describe.each(fixtures)('Windows-$cp', ({ cp, encoding, decoding, character, code }) => {
	it('matches Windows for every encoded UTF-16 unit, including best fits', () => {
		const page = dbcsTable(cp, DEFAULT_ENV);
		expect(page.encode.byteLength + page.decode.byteLength).toBe(256 * 1024);
		expect(digest(page.encode)).toBe(encoding);
		expect(dbcsTable(cp, DEFAULT_ENV)).toBe(page);
	});
	it('matches one- and two-byte decoding, including invalid pairs and private characters', () => {
		const page = dbcsTable(cp, DEFAULT_ENV);
		const units = Uint16Array.from({ length: 65536 }, (_, i) => {
			const bytes =
				i < 256
					? binaryString('', i)
					: binaryString(String.fromCharCode((i >> 8) | ((i & 255) << 8)));
			const text = decodeDbcs(bytes, page, DEFAULT_ENV);
			return text.length === 1 ? text.charCodeAt(0) : 0;
		});
		expect(digest(units)).toBe(decoding);
	});
	it('uses the selected page for Asc and Chr without changing default conversions', () => {
		const env = makeEnv({ locale: makeLocale({ ansiCodePage: cp }) });
		expect(asc(vStr(character), env)).toEqual(vInt(code - 65536));
		expect(chr(vInt(code - 65536), env)).toEqual(vStr(character));
		expect(chr(vLng(code), env)).toEqual(vStr(character));
		expect(asc(vStr(character))).toEqual(vInt(63));
		expect(strConv(vStr('Aa'), vInt(5), env)).toEqual(vStr('ＡＡ'));
		expect(strConv(vStr(character), vInt(128), vInt(1033), env)).toEqual(binaryString('', 63));
	});
	it('checks conversion limits and allows interruption during lookup construction', () => {
		const small = makeEnv({ limits: makeLimits({ maxStringLength: 1 }) });
		const bytes = Uint8Array.of(code >> 8, code & 255);
		expect(decodeAnsi(bytes, cp, small)).toBe(character);
		expect(() => decodeAnsi(Uint8Array.of(...bytes, 0), cp, small)).toThrow(
			expect.objectContaining({ number: 14 }),
		);
		expect(() => encodeAnsi(character + 'A', cp, small)).toThrow(
			expect.objectContaining({ number: 14 }),
		);
		const cancelled = makeEnv({
			meter: {
				charge() {},
				poll() {
					throw new Error('cancel');
				},
			},
		});
		expect(() => buildCjkPage(cp, cancelled)).toThrow('cancel');
		expect(() => buildCjkPage(cp, DEFAULT_ENV, { decode: () => '?' })).toThrow(
			expect.objectContaining({ number: 5 }),
		);
	});
});

it('distinguishes the CP936 euro and Windows private mappings from GB18030', () => {
	expect(decodeAnsi(Uint8Array.of(0x80, 0xa2, 0xe3, 0xa3, 0xa0), 936)).toBe('€\ue76c\ue5e5');
});

it('preserves Big5 user-defined rows and chooses the Windows duplicate for 十', () => {
	expect(decodeAnsi(Uint8Array.of(0x81, 0x40, 0xa2, 0xcc, 0xa4, 0x51), 950)).toBe('\ueeb8十十');
	expect(encodeAnsi('十', 950)).toEqual(Uint8Array.of(0xa4, 0x51));
});

it('round-trips every modern Hangul syllable, including the 8,822 UHC extensions', () => {
	const all = Array.from({ length: 11172 }, (_, i) => String.fromCharCode(0xac00 + i)).join('');
	expect(decodeAnsi(encodeAnsi(all, 949), 949)).toBe(all);
	expect(encodeAnsi('갂힣', 949)).toEqual(Uint8Array.of(0x81, 0x41, 0xc6, 0x52));
});
