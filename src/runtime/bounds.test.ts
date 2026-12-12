// Resource bounds: VBA source is untrusted, so every allocation a program controls is capped and
// every search is bounded. Each case is the smallest input that shows the class of defect, run
// under a time budget; a safe build answers with a VBA error (or a bounded result), never a hang
// or an exhausted heap.
import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { arrayOf } from './array-build';
import { cat } from './arith';
import { collectionObject } from './collection';
import { letAs, scalar, toDbl, toStr } from './coerce';
import { parseDate } from './date-text';
import { VbaAbort, VbaRuntimeError } from './errors';
import { formatValue } from './format';
import { formatNumber } from './format-fn';
import type { VbaObject } from './host';
import { isNumeric } from './information';
import { environ } from './interaction';
import { likeMatch } from './like';
import { LikePatternCache } from './like-cache';
import { makeLimits } from './limits';
import { DEFAULT_ENV, makeEnv } from './env';
import { createSession } from './session';
import { lCase, midBAssign, space, string, stringS, uCase } from './strings';
import { strConv } from './strings-conv';
import { join, replace, split } from './strings-search';
import { fromJs, VT, vArr, vDbl, vInt, vLng, vObj, vStr } from './value';

const small = {
	...DEFAULT_ENV,
	limits: makeLimits({ maxStringLength: 1000, maxArrayElements: 100 }),
};

function outcome(f: () => unknown): string {
	try {
		f();
		return 'ok';
	} catch (e) {
		if (e instanceof VbaRuntimeError) return `error ${e.number}`;
		if (e instanceof VbaAbort) return `abort ${e.reason}`;
		throw e;
	}
}

function timed(f: () => unknown): { result: string; ms: number } {
	const start = performance.now();
	const result = outcome(f);
	return { result, ms: performance.now() - start };
}

describe('allocation limits', () => {
	it('rejects a fixed string array element wider than the configured string limit', () => {
		expect(
			outcome(
				() =>
					new VbaArray(VT.String, [{ lo: 0, hi: 0 }], {
						fixedStringLength: 1001,
						env: small,
					}),
			),
		).toBe('error 14');
	});

	it('a string longer than the limit raises error 14 before it is built', () => {
		expect(outcome(() => space(vLng(1001), small))).toBe('error 14');
		expect(outcome(() => string(vLng(1001), vInt(-128), small))).toBe('error 14');
		expect(outcome(() => stringS(vLng(2_000_000_000), vStr('x')))).toBe('error 14');
		expect(outcome(() => cat(vStr('x'.repeat(600)), vStr('x'.repeat(600)), small))).toBe(
			'error 14',
		);
	});

	it('MidB assignment checks the result length and meters long unaligned writes', () => {
		const target = vStr('a'.repeat(1001));
		expect(outcome(() => midBAssign(target, vLng(2), undefined, target, small))).toBe('error 14');

		let work = 0;
		const env = makeEnv({ meter: { charge: (units) => (work += units) } });
		const result = midBAssign(target, vLng(2), vLng(2_000_000_000), target, env);
		expect(toStr(result)).toHaveLength(1001);
		expect(work).toBeGreaterThan(1001);
	});

	it('Join caps the combined contents and delimiters at the string limit', () => {
		const source = vArr(arrayOf([vStr('a'.repeat(400)), vStr('b'.repeat(400))]));
		expect(join(source, vStr(' '.repeat(200)), small)).toEqual(
			vStr('a'.repeat(400) + ' '.repeat(200) + 'b'.repeat(400)),
		);
		expect(outcome(() => join(source, vStr(' '.repeat(201)), small))).toBe('error 14');
	});

	it('Replace stops growing at the string limit', () => {
		const { result, ms } = timed(() =>
			replace(
				vStr('a'.repeat(500)),
				vStr('a'),
				vStr('bbbbbbbbbb'),
				undefined,
				undefined,
				undefined,
				0,
				small,
			),
		);
		expect(result).toBe('error 14');
		expect(ms).toBeLessThan(500);
	});

	it('Replace honors a cooperative cancellation during ordinary string substitution', () => {
		const replaceItems = (items: string, env = DEFAULT_ENV) =>
			replace(vStr(items), vStr('item'), vStr('entry'), undefined, undefined, undefined, 0, env);
		const items = 'item;'.repeat(2048);
		const cancelled = makeEnv({
			meter: {
				charge() {},
				poll() {
					throw new VbaAbort('cancel', 'Cancelled by test host');
				},
			},
		});
		expect(toStr(replaceItems('item;', cancelled))).toBe('entry;');
		expect(toStr(replaceItems(items))).toBe('entry;'.repeat(2048));
		expect(outcome(() => replaceItems(items, cancelled))).toBe('abort cancel');
	});

	it('an array larger than the limit raises error 7; too many dimensions raise 9', () => {
		expect(outcome(() => new VbaArray(VT.Long, [{ lo: 0, hi: 1000 }], { env: small }))).toBe(
			'error 7',
		);
		expect(outcome(() => new VbaArray(VT.Long, [{ lo: 0, hi: 2_000_000_000 }]))).toBe('error 7');
		const dims = Array.from({ length: 61 }, () => ({ lo: 0, hi: 0 }));
		expect(outcome(() => new VbaArray(VT.Long, dims))).toBe('error 9');
		const a = new VbaArray(VT.Long, [{ lo: 0, hi: 1 }], { env: small });
		expect(outcome(() => a.redim([{ lo: 0, hi: 1000 }], true))).toBe('error 7');
		expect(
			outcome(() => split(vStr(','.repeat(500)), vStr(','), undefined, undefined, 0, small)),
		).toBe('error 7');
	});

	it('StrConv checks the full decoded Byte array length before building the string', () => {
		const bytes = vArr(new VbaArray(VT.Byte, [{ lo: 0, hi: 2 }]));
		const env = makeEnv({ limits: makeLimits({ maxStringLength: 2 }) });
		expect(outcome(() => strConv(bytes, vInt(64), env))).toBe('error 14');
	});

	it('a Collection past its item limit raises error 7', () => {
		const c = collectionObject(makeEnv({ limits: makeLimits({ maxCollectionItems: 3 }) }));
		for (let i = 0; i < 3; i++) c.call('Add', [vInt(i)]);
		expect(outcome(() => c.call('Add', [vInt(4)]))).toBe('error 7');
	});
});

describe('bounded work', () => {
	it('Like with many stars on a long string is polynomial, and capped', () => {
		const source = 'a'.repeat(3000);
		const pattern = `${'*a'.repeat(30)}b`;
		const { result, ms } = timed(() => likeMatch(source, pattern));
		expect(result).toBe('ok');
		expect(ms).toBeLessThan(2000);
		expect(
			outcome(() =>
				likeMatch(source, pattern, 0, makeEnv({ limits: makeLimits({ maxIterations: 1000 }) })),
			),
		).toBe('abort limit');
	});

	it('huge exponents in numeric text overflow instead of building huge numbers', () => {
		expect(outcome(() => toDbl(vStr('1e99999')))).toBe('error 6');
		expect(outcome(() => letAs(VT.Decimal, vStr('1e99999')))).toBe('error 6');
		expect(outcome(() => letAs(VT.Currency, vStr('1e99999')))).toBe('error 6');
		// Office: CDbl("1E99999") and CDbl("1E100001") both overflow.
		expect(outcome(() => toDbl(vStr(`1e${'9'.repeat(400)}`)))).toBe('error 6');
		const { ms } = timed(() => letAs(VT.Long, vStr(`0.${'0'.repeat(100_000)}1`)));
		expect(ms).toBeLessThan(1000);
	});

	it('the date parser refuses long input at once', () => {
		const { ms } = timed(() => parseDate(`${'1/'.repeat(100_000)}1`));
		expect(parseDate(`${'1/'.repeat(100_000)}1`)).toBeUndefined();
		expect(ms).toBeLessThan(200);
	});
});

describe('review regressions: safety', () => {
	it('a default member that returns its own object stops at depth 16 with error 443', () => {
		const self: VbaObject = {
			typeName: () => 'Loop',
			get: () => vObj(self),
			let: () => undefined,
			set: () => undefined,
			call: () => vObj(self),
		};
		const { result, ms } = timed(() => scalar(vObj(self)));
		expect(result).toBe('error 443');
		expect(ms).toBeLessThan(200);
	});

	it('the Like cache is bounded, keeps no long pattern, and charges compile work', () => {
		const cache = new LikePatternCache(4, 16);
		const env = makeEnv({ likeCache: cache });
		for (let i = 0; i < 10; i++) likeMatch('x', `x${i}*`, 0, env);
		expect(cache.size).toBe(4);
		cache.clear();
		likeMatch('x', `x${'?'.repeat(100)}`, 0, env);
		expect(cache.size).toBe(0);
		const tight = makeEnv({ limits: makeLimits({ maxIterations: 1000 }) });
		expect(outcome(() => likeMatch('x', 'x'.repeat(5000), 0, tight))).toBe('abort limit');
	});

	it('string results check their length while they are built', () => {
		expect(outcome(() => uCase(vStr('x'.repeat(2000)), small))).toBe('error 14');
		expect(outcome(() => lCase(vStr('x'.repeat(2000)), small))).toBe('error 14');
		expect(outcome(() => strConv(vStr('x'.repeat(600)), vInt(64), small))).toBe('error 14');
		// Counts the limit checks instead of timing the call, which made this test flaky under load:
		// a check only at the end reads the limit once, a check per token stops after a few hundred.
		let checks = 0;
		const counted = {
			...small,
			limits: {
				...small.limits,
				get maxStringLength() {
					checks += 1;
					return small.limits.maxStringLength;
				},
			},
		};
		const tokens = 100_000;
		expect(outcome(() => formatValue(vDbl(1), 'ttttt'.repeat(tokens), 1, 1, counted))).toBe(
			'error 14',
		);
		expect(checks).toBeGreaterThan(1);
		expect(checks).toBeLessThan(tokens / 10);
		expect(outcome(() => formatValue(vStr('x'), '@'.repeat(5000), 1, 1, small))).toBe('error 14');
	});

	it('FormatNumber takes its digit count modulo 256, as Office does', () => {
		const text = formatNumber(vInt(1), vInt(300)) as { v: string };
		expect(text.v).toBe(`1.${'0'.repeat(44)}`);
		expect(formatNumber(vDbl(1.5), vInt(256))).toEqual(vStr('2.'));
	});

	it('reads numeric text in linear time, keeping the order of very long numbers', () => {
		const million = '1'.repeat(1_000_000);
		const { result, ms } = timed(() => toDbl(vStr(million)));
		expect(result).toBe('error 6');
		expect(ms).toBeLessThan(1000);
		expect(timed(() => isNumeric(vStr(`0.${million}`))).ms).toBeLessThan(1000);
		expect(outcome(() => toDbl(vStr('9'.repeat(4_000_000))))).toBe('error 6');
		expect(toDbl(vStr(`6${'0'.repeat(300)}e-300`))).toBe(6);
	});

	it('values from the host are checked: unknown objects and environment results', () => {
		expect(outcome(() => fromJs({}))).toBe('error 458');
		expect(outcome(() => fromJs(2n ** 70n))).toBe('error 6');
		const plain: Record<string, string> = {};
		const s = createSession({ environ: (name) => plain[name] });
		expect(environ(s, vStr('toString'))).toEqual(vStr(''));
		const hostile = createSession({
			environ: () => (() => 'x') as unknown as string,
		});
		expect(environ(hostile, vStr('PATH'))).toEqual(vStr(''));
	});
});
