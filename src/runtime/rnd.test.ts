import { describe, expect, it } from 'vitest';
import { nextSeed, randomize, rnd } from './rnd';
import { createSession, RND_INITIAL_SEED } from './session';
import { vDbl, vInt, type Value } from './value';

const num = (v: Value): number => (v as { v: number }).v;

describe('Rnd', () => {
	it('steps the 24-bit generator and returns a Single in [0, 1)', () => {
		const s = createSession();
		const first = num(rnd(s));
		expect(s.rnd.seed).toBe(nextSeed(RND_INITIAL_SEED));
		expect(first).toBe(Math.fround(nextSeed(RND_INITIAL_SEED) / 0x1000000));
		expect(rnd(s).vt).toBe(4);
	});
	it('repeats the last number for Rnd(0)', () => {
		const s = createSession();
		const a = num(rnd(s));
		expect(num(rnd(s, vInt(0)))).toBe(a);
	});
	it('reseeds the same way for the same negative argument', () => {
		const a = createSession();
		const b = createSession();
		rnd(b);
		expect(num(rnd(a, vInt(-7)))).toBe(num(rnd(b, vInt(-7))));
	});
	it('seeds Randomize without an argument from the session clock', () => {
		const at = (ms: number) => createSession({ clock: () => new Date(2020, 0, 1, 0, 0, 0, ms) });
		const a = at(100);
		const b = at(100);
		randomize(a);
		randomize(b);
		expect(a.rnd.seed).toBe(b.rnd.seed);
		const c = at(500);
		randomize(c);
		expect(c.rnd.seed).not.toBe(a.rnd.seed);
	});
	it('keeps the seed within 24 bits', () => {
		const s = createSession();
		randomize(s, vDbl(1e300));
		expect(s.rnd.seed).toBeGreaterThanOrEqual(0);
		expect(s.rnd.seed).toBeLessThan(0x1000000);
	});
});
