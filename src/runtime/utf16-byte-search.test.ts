import { expect, it, vi } from 'vitest';
import { vStr } from './value';
import { makeEnv } from './env';
import { makeLimits } from './limits';
import { indexOfUtf16LeBytes } from './utf16-byte-search';

it('bounds the search prefix buffer before allocating it', () => {
	const env = makeEnv({ limits: makeLimits({ maxArrayElements: 3 }) });
	expect(() => indexOfUtf16LeBytes(vStr('aaaa'), vStr('aa'), 0, env)).toThrow(
		expect.objectContaining({ number: 7 }),
	);
});

it('reports and polls work during repeated overlapping prefixes', () => {
	const charge = vi.fn();
	const poll = vi.fn();
	const env = makeEnv({ meter: { charge, poll } });
	const input = 'a'.repeat(8000) + 'b';
	expect(indexOfUtf16LeBytes(vStr(input), vStr('aaaaab'), 0, env)).toBe(2 * 7995);
	expect(charge).toHaveBeenCalledWith(input.length * 2 + 12);
	expect(poll).toHaveBeenCalled();
});
