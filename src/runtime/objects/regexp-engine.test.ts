import { describe, expect, it } from 'vitest';
import { makeEnv, type WorkMeter } from '../env';
import { VbaAbort, VbaRuntimeError } from '../errors';
import { makeLimits } from '../limits';
import { findMatches, testPattern, type MatchData } from './regexp-match';
import { agreesWithEcmaScript } from './__fixtures__/regexp-ecma';
import { compilePattern } from './regexp-program';
import { parsePattern } from './regexp-syntax';
import { MAX_BITMAPS } from './regexp-sets';

const plain = { ignoreCase: false, multiLine: false };

/** A seeded generator, so a failure names the pattern that reproduces it. */
function random(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s * 1664525 + 1013904223) >>> 0;
		return s / 2 ** 32;
	};
}

/** Random patterns over a small alphabet whose syntax JavaScript reads the same way. */
function pattern(rand: () => number): string {
	let groups = 0;
	const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
	const atom = (depth: number): string => {
		const r = rand();
		if (depth < 3 && r < 0.25) {
			const open = pick(['(', '(', '(?:', '(?=', '(?!']);
			if (open === '(') groups++;
			return `${open}${alt(depth + 1)})`;
		}
		if (r < 0.32 && groups > 0) return `\\${1 + Math.floor(rand() * groups)}`;
		if (r < 0.38) return pick(['^', '$', '\\b', '\\B']);
		return pick(['a', 'b', 'a', 'b', '.', '[ab]', '[^a]', ' ']);
	};
	const term = (depth: number): string => {
		const a = atom(depth);
		if (/^(\^|\$|\\b|\\B)$/.test(a) || rand() < 0.5) return a;
		return a + pick(['*', '+', '?', '{0,2}', '{2}', '{1,}']) + (rand() < 0.3 ? '?' : '');
	};
	const seq = (depth: number): string => {
		let s = '';
		for (let n = 1 + Math.floor(rand() * 3); n > 0; n--) s += term(depth);
		return s;
	};
	const alt = (depth: number): string =>
		rand() < 0.2 ? `${seq(depth)}|${seq(depth)}` : seq(depth);
	return alt(0);
}

/** Every match as JavaScript's own engine finds it, stepping on as findMatches does. */
function native(p: string, subject: string): MatchData[] {
	const re = new RegExp(p, 'g');
	const out: MatchData[] = [];
	for (let from = 0; from <= subject.length;) {
		re.lastIndex = from;
		const m = re.exec(subject);
		if (!m) break;
		out.push({ value: m[0], index: m.index, groups: m.slice(1) });
		from = m.index + Math.max(m[0].length, 1);
	}
	return out;
}

const abort = (f: () => unknown): VbaAbort | VbaRuntimeError | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaAbort || e instanceof VbaRuntimeError) return e;
		throw e;
	}
	return undefined;
};

describe('the RegExp engine', () => {
	it('matches as ECMAScript does wherever VBScript agrees', () => {
		const rand = random(20261206);
		const env = makeEnv();
		let compared = 0;
		for (let i = 0; i < 3000; i++) {
			const p = pattern(rand);
			if (!agreesWithEcmaScript(parsePattern(p).root)) continue;
			const c = compilePattern(p, plain);
			for (let k = 0; k < 4; k++) {
				let subject = '';
				for (let n = Math.floor(rand() * 9); n > 0; n--)
					subject += 'abab \n'[Math.floor(rand() * 6)];
				expect([p, subject, findMatches(c, subject, true, env)]).toEqual([
					p,
					subject,
					native(p, subject),
				]);
				compared++;
			}
		}
		expect(compared).toBeGreaterThan(5000);
	});

	it('ends catastrophic backtracking in the work limit', () => {
		const env = makeEnv({ limits: makeLimits({ maxIterations: 200_000 }) });
		const shapes: [string, string][] = [
			['^(a+)+$', `${'a'.repeat(40)}!`],
			['(a|a)*b', 'a'.repeat(40)],
			['(a|aa)+$', `${'a'.repeat(60)}!`],
			['(.*a){20}', 'a'.repeat(40)],
			['\\d+\\d+\\d+$', `${'1'.repeat(5000)}x`],
			['^(\\w+\\s?)*$', `${'word '.repeat(12)}!`],
			['(?:a+)+(?:b+)+c', 'a'.repeat(30) + 'b'.repeat(30)],
		];
		for (const [p, subject] of shapes) {
			const t = Date.now();
			const e = abort(() => testPattern(compilePattern(p, plain), subject, env));
			expect([p, e instanceof VbaAbort && e.reason]).toEqual([p, 'limit']);
			expect(Date.now() - t).toBeLessThan(2000);
		}
	});

	it('ends every random pattern, whatever repeats nothing', () => {
		const rand = random(7);
		const env = makeEnv({ limits: makeLimits({ maxIterations: 1_000_000 }) });
		for (let i = 0; i < 3000; i++) {
			const p = pattern(rand);
			const e = abort(() => findMatches(compilePattern(p, plain), 'aabab ba', true, env));
			expect([p, e instanceof VbaRuntimeError ? e.number : e]).toEqual([p, e ? 445 : undefined]);
		}
	});

	it('asks the meter whether the run may go on', () => {
		let polls = 0;
		const meter: WorkMeter = {
			charge: () => undefined,
			poll: () => {
				if (++polls === 3) throw new VbaAbort('cancel');
			},
		};
		const env = makeEnv({ meter });
		const e = abort(() => testPattern(compilePattern('^(a+)+$', plain), `${'a'.repeat(30)}!`, env));
		expect((e as VbaAbort).reason).toBe('cancel');
		expect(polls).toBe(3);
	});

	it('runs long subjects without deep recursion or a large stack', () => {
		const env = makeEnv();
		const subject = `${'x'.repeat(1_000_000)}y`;
		expect(testPattern(compilePattern('^.*y$', plain), subject, env)).toBe(true);
		expect(testPattern(compilePattern('^x*?y', plain), subject, env)).toBe(true);
		const [m] = findMatches(
			compilePattern('(?:x|z)+(y)', plain),
			subject.slice(-50_000),
			false,
			env,
		);
		expect(m?.groups).toEqual(['y']);
		const small = makeEnv({ limits: makeLimits({ maxArrayElements: 1000 }) });
		const e = abort(() =>
			testPattern(compilePattern('(?:x|z)+y', plain), subject.slice(-50_000), small),
		);
		expect((e as VbaRuntimeError).number).toBe(7);
	});

	it('refuses patterns nested too deep for the stack', () => {
		const deep = `${'('.repeat(5000)}a${')'.repeat(5000)}`;
		expect((abort(() => compilePattern(deep, plain)) as VbaRuntimeError).number).toBe(445);
	});
});

describe('compiling a RegExp', () => {
	const setsOf = (p: string, options = plain) =>
		new Set(
			compilePattern(p, options)
				.code.map((i) => i.set)
				.filter((s) => s !== null),
		);

	it('builds each set of a pattern once, however often it repeats', () => {
		expect(setsOf('.'.repeat(100_000)).size).toBe(1);
		expect(setsOf('\\w\\d.'.repeat(30_000), { ignoreCase: true, multiLine: false }).size).toBe(3);
		// A list of a few ranges takes a few words, not a 65,536-bit table.
		for (const set of setsOf('.\\w\\d\\s[a-z]')) expect(set?.length).toBeLessThanOrEqual(32);
	});

	it('builds a class of many ranges without visiting each unit of each range', () => {
		// [\x01-￿\x01-￿...], 40,000 times the same 65,535 units.
		const full = `[${`\\x01-${String.fromCharCode(0xffff)}`.repeat(40_000)}]`;
		const start = Date.now();
		const c = compilePattern(full, plain);
		expect(Date.now() - start).toBeLessThan(2000);
		expect(testPattern(c, 'x', makeEnv())).toBe(true);
		expect(testPattern(c, '\u0000', makeEnv())).toBe(false);
	});

	it('matches the same units whether a set is a list or a bitmap', () => {
		// 20 ranges: a bitmap; 3 ranges: a list. Both against the native engine.
		const many = `[${Array.from({ length: 20 }, (_, i) => `${String.fromCharCode(0x41 + 3 * i)}`).join('')}]`;
		for (const source of [many, '[^b-dx]', '[ZA]']) {
			for (const ignoreCase of [false, true]) {
				const c = compilePattern(source, { ignoreCase, multiLine: false });
				const native = new RegExp(source, ignoreCase ? 'i' : '');
				for (let u = 0; u < 0x300; u++) {
					const ch = String.fromCharCode(u);
					expect([source, ignoreCase, u, testPattern(c, ch, makeEnv())]).toEqual([
						source,
						ignoreCase,
						u,
						native.test(ch),
					]);
				}
			}
		}
	});

	it('refuses a pattern too long to compile with error 7', () => {
		expect(
			(abort(() => compilePattern('.'.repeat(300_000), plain)) as VbaRuntimeError).number,
		).toBe(7);
	});

	it('refuses a pattern with more distinct bitmap classes than the cap with error 7', () => {
		// Class k holds 17 single units from its own block of code units: a bitmap of 8 KiB.
		const bitmapClass = (k: number) =>
			`[${Array.from({ length: 17 }, (_, j) => String.fromCharCode(0x400 + k * 40 + j * 2)).join('')}]`;
		const classes = (n: number) => Array.from({ length: n }, (_, k) => bitmapClass(k)).join('');
		expect(() => compilePattern(classes(MAX_BITMAPS), plain)).not.toThrow();
		// Repeating one class builds it once: it counts once.
		expect(() => compilePattern(bitmapClass(0).repeat(MAX_BITMAPS * 2), plain)).not.toThrow();
		const tooMany = abort(() => compilePattern(classes(MAX_BITMAPS + 1), plain));
		expect((tooMany as VbaRuntimeError).number).toBe(7);
	});
});
