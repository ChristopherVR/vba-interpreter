import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
	ansiChar,
	ansiCode,
	ansiRoundTrip,
	asc,
	ascW,
	chr,
	chrW,
	decodeAnsi,
	encodeAnsi,
	makeEnv,
	makeLocale,
	makeLimits,
	strConv,
	stringS,
	vInt,
	vStr,
	VbaRuntimeError,
} from './index';

// Public Windows NLS conversion output on Windows NT 10.0.26300, SHA-256.
// Encoding: for every UTF-16 unit 0..65535 separately, append the single
// byte returned by WideCharToMultiByte(cp,0,&unit,1,&byte,1,NULL,NULL).
// Decoding: UTF-16LE bytes, without BOM, returned by MultiByteToWideChar
// (cp,0,bytes,256,units,256) for bytes 0..255 in order. Windows-1252 is
// the original Excel capture and agrees with Windows on all 65,536 units.
const fixtures = [
	{
		cp: 1250,
		encoding: 'db5618f74f404df920bebef17cd34ea8b2e24f6ac24e03cca40338d86c121304',
		decoding: '083e8699d4ea3429b02b429a7f25b809849cf81e2116ef4ed0d4b96eb34ef90a',
	},
	{
		cp: 1251,
		encoding: '6c6b0905ab4bb9b0233606b33c64fb5e94ea816a22f3f4224720304564f2e6a3',
		decoding: 'b1ce72e8de9ab26261094800e12f0eb3cdd2c35a23667aefad6669164a603bf3',
	},
	{
		cp: 1252,
		encoding: '543f5814d476da3e989c26bd886f73c874126d5e14657bd78f761ed575658ab4',
		decoding: '0048a1d8df12622c52e110e4bd0b4da053b1e0be5ba70d92c0233763d1be53f9',
	},
] as const;
const digest = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

describe.each(fixtures)('Windows-$cp', ({ cp, encoding, decoding }) => {
	it('matches every Windows code unit, including best fits and replacements', () => {
		const encoded = Uint8Array.from({ length: 65536 }, (_, i) => ansiCode(i, cp));
		expect(digest(encoded)).toBe(encoding);
	});
	it('matches all 256 bytes and roundtrips them without loss', () => {
		const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
		const decoded = decodeAnsi(bytes, cp);
		expect(digest(Buffer.from(decoded, 'utf16le'))).toBe(decoding);
		expect(encodeAnsi(decoded, cp)).toEqual(bytes);
	});

	it('bounds the decoded string using the active session limits', () => {
		const env = makeEnv({
			locale: makeLocale({ ansiCodePage: cp }),
			limits: makeLimits({ maxStringLength: 3 }),
		});
		expect(() => strConv(vStr('12'), vInt(64), env)).toThrow(VbaRuntimeError);
	});
});

it.each([
	[1250, 'Ł', 'ł', 163, 179],
	[1251, 'П', 'п', 207, 239],
	[1252, 'É', 'é', 201, 233],
] as const)(
	'uses page %i for ANSI operations and leaves wide operations alone',
	(cp, upper, lower, first, second) => {
		const env = makeEnv({ locale: makeLocale({ ansiCodePage: cp }) });
		expect(asc(vStr(upper), env)).toEqual(vInt(first));
		expect(chr(vInt(second), env)).toEqual(vStr(lower));
		expect(ascW(vStr(upper), env)).toEqual(vInt(upper.charCodeAt(0)));
		expect(chrW(vInt(second), env)).toEqual(vStr(String.fromCharCode(second)));
		expect(stringS(vInt(3), vInt(second), env)).toEqual(vStr(lower.repeat(3)));
		expect(strConv(vStr(lower), vInt(1), env)).toEqual(vStr(upper));
		const bytes = strConv(vStr(upper + '\0' + lower), vInt(128), env);
		expect(bytes).toEqual({ vt: 8, v: String.fromCharCode(first), tailByte: second });
		expect(strConv(bytes, vInt(64), env)).toEqual(vStr(upper + '\0' + lower));
	},
);

it('preserves Excel Western defaults and chooses representable letters on each page', () => {
	expect(ansiCode(0x03a3)).toBe(83);
	expect(ansiChar(0x80)).toBe('€');
	expect(ansiChar(0x80, 1251)).toBe('Ђ');
	expect(ansiRoundTrip('ŁП')).toBe('L?');
	expect(ansiRoundTrip('ŁП', 1250)).toBe('Ł?');
	expect(ansiRoundTrip('ŁП', 1251)).toBe('LП');
	expect(ansiCode(0x202f, 1251)).toBe(0xa0);
	expect(() => ansiCode(65, 932 as 1250)).toThrow(VbaRuntimeError);
});
