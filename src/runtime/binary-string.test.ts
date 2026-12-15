import { expect, it, vi } from 'vitest';
import { assignArray } from './array-build';
import { letAs } from './coerce';
import { alignString } from './index';
import { cat } from './concat';
import { makeEnv } from './env';
import { makeLimits } from './limits';
import { chrB, midB, rightB } from './strings';
import { strConv, strToBytes } from './strings-conv';
import { inStrB } from './strings-search';
import { VT, vInt, vLng, vStr } from './value';

const small = makeEnv({ limits: makeLimits({ maxStringLength: 2, maxArrayElements: 2 }) });
const odd = cat(vStr('A'), chrB(vInt(0)));

it('counts a trailing zero in String and Byte() limits before allocating', () => {
	const stringLimit = expect.objectContaining({ number: 14 });
	const arrayLimit = expect.objectContaining({ number: 7 });
	expect(() => cat(odd, vStr('B'), small)).toThrow(stringLimit);
	expect(() => cat(vStr('B'), odd, small)).toThrow(stringLimit);
	expect(() => strConv(odd, vInt(64), small)).toThrow(stringLimit);
	expect(() => assignArray(VT.Byte, odd, small)).toThrow(arrayLimit);
	expect(() => inStrB(undefined, odd, odd, undefined, 0, small)).toThrow(arrayLimit);
	expect(() => letAs(VT.String, strToBytes('ABC'), small)).toThrow(stringLimit);
	expect(midB(odd, vInt(1), vLng(2147483647), small)).toEqual(odd);
});

it('meters and polls an unaligned slice across many code units', () => {
	const charge = vi.fn();
	const poll = vi.fn();
	const env = makeEnv({ meter: { charge, poll } });
	const shifted = rightB(vStr('a'.repeat(5000)), vLng(9999), env);
	expect(shifted).toEqual({ vt: VT.String, v: '\u6100'.repeat(4999), tailByte: 0 });
	expect(charge).toHaveBeenCalledWith(9999);
	expect(poll).toHaveBeenCalled();
});

it('round trips every byte across odd boundaries including embedded NULs', () => {
	const input = vStr('a\0b\u20acC');
	const packed = strConv(input, vInt(128));
	const bytes = assignArray(VT.Byte, packed);
	expect(bytes.values().map((b) => b.vt === VT.Byte && b.v)).toEqual([97, 0, 98, 128, 67]);
	expect(strConv(packed, vInt(64))).toEqual(input);
});

it('aligns only complete units, checking output size including the preserved final byte', () => {
	const input = cat(vStr('AB'), chrB(vInt(0)));
	const source = cat(vStr('Z'), chrB(vInt(255)));
	expect(alignString(input, source, 'left')).toEqual({ vt: VT.String, v: 'Z ', tailByte: 0 });
	expect(alignString(input, source, 'right')).toEqual({ vt: VT.String, v: ' Z', tailByte: 0 });
	expect(alignString(vStr('AB'), source, 'right', small)).toEqual(vStr(' Z'));
	expect(() => alignString(input, source, 'left', small)).toThrow(
		expect.objectContaining({ number: 14 }),
	);
	const charge = vi.fn();
	alignString(vStr('A'.repeat(2048)), source, 'left', makeEnv({ meter: { charge } }));
	expect(charge).toHaveBeenCalledWith(2048);
});
