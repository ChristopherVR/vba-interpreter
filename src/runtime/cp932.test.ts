import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { binaryString } from './binary-string';
import { buildJapanesePage, japanesePage } from './cp932';
import { decodeDbcs } from './dbcs';
import { DEFAULT_ENV, makeEnv } from './env';

const digest = (units: Uint16Array) => {
	const bytes = Buffer.alloc(units.length * 2);
	for (let i = 0; i < units.length; i++) bytes.writeUInt16LE(units[i]!, i * 2);
	return createHash('sha256').update(bytes).digest('hex');
};

it('refuses an incompatible host decoder', () => {
	expect(() => buildJapanesePage(DEFAULT_ENV, { decode: () => '?' })).toThrow(
		expect.objectContaining({ number: 5 }),
	);
});

it('can interrupt lookup construction and retry with no partial data', () => {
	const env = makeEnv({
		meter: {
			charge() {},
			poll() {
				throw new Error('cancel');
			},
		},
	});
	expect(() => buildJapanesePage(env)).toThrow('cancel');
	const page = japanesePage(DEFAULT_ENV);
	expect(page.decode.byteLength + page.encode.byteLength).toBe(256 * 1024);
	expect(japanesePage(DEFAULT_ENV)).toBe(page);
});

// Public Windows NT 10.0.26300 NLS observations, little endian unsigned 16-bit
// values in input order. Encoding: WideCharToMultiByte(932,0,&unit,1,bytes,2,
// NULL,NULL) for each UTF-16 unit. Store a pair as lead * 256 + trail.
// Decoding: MultiByteToWideChar(932,0,bytes,count,units,2) for each byte,
// then every two-byte input 0100..FFFF. Store zero for a two-unit result.
it('matches the Windows-932 encoding of all 65,536 code units, including duplicate choices', () => {
	const page = japanesePage(DEFAULT_ENV);
	expect(digest(page.encode)).toBe(
		'83fbed7f0d42ea9fab467ae6bd4f3cb05b128dd970389c5f47ea1ed79a536cf2',
	);
});

it('matches Windows decoding including invalid trails, NUL and private use mappings', () => {
	const page = japanesePage(DEFAULT_ENV);
	const units = Uint16Array.from({ length: 65536 }, (_, i) => {
		const bytes =
			i < 256
				? binaryString('', i)
				: binaryString(String.fromCharCode((i >> 8) | ((i & 255) << 8)));
		const text = decodeDbcs(bytes, page, DEFAULT_ENV);
		return text.length === 1 ? text.charCodeAt(0) : 0;
	});
	expect(digest(units)).toBe('7e2c6a89a65098aa37a4f8fa9d89f027beea1fd61a336d03ebb1a325b18e3ea2');
});
