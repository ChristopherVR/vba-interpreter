import { describe, expect, it } from 'vitest';
import { makeEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import type { VbaObject } from '../host';
import { makeLimits } from '../limits';
import { createSession } from '../session';
import { EMPTY, NULL, vBool, vInt, vStr, type Value } from '../value';
import { createRegExp } from './regexp';
import { foldText, foldUnit } from './regexp-fold';
import { parsePattern } from './regexp-syntax';
import { findMatches, testPattern } from './regexp-match';
import { compilePattern } from './regexp-program';

/** A string of UTF-16 code units. */
const u = (...units: number[]): string => String.fromCharCode(...units);

const error = (f: () => unknown): { number: number; description: string } | undefined => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return { number: e.number, description: e.description };
		throw e;
	}
	return undefined;
};
const code = (f: () => unknown): number | undefined => error(f)?.number;

function regExp(pattern: string, flags = '', limits?: Parameters<typeof makeLimits>[0]): VbaObject {
	const re = createRegExp(createSession(limits ? { limits: makeLimits(limits) } : {}));
	re.let('Pattern', [], vStr(pattern));
	if (flags.includes('g')) re.let('Global', [], vBool(true));
	if (flags.includes('i')) re.let('IgnoreCase', [], vBool(true));
	if (flags.includes('m')) re.let('MultiLine', [], vBool(true));
	return re;
}

const str = (v: unknown): string => (v as { v: string }).v;
const num = (v: unknown): number => (v as { v: number }).v;
const obj = (v: unknown): VbaObject => (v as { v: VbaObject }).v;

/** Every match as value@index. */
function matches(re: VbaObject, subject: string): string[] {
	const ms = obj(re.get('Execute', [vStr(subject)]));
	const out: string[] = [];
	for (const m of ms.enumerate?.() as Iterable<Value>)
		out.push(`${str(obj(m).get('Value', []))}@${num(obj(m).get('FirstIndex', []))}`);
	return out;
}

const replace = (re: VbaObject, s: string, by: string): string =>
	str(re.get('Replace', [vStr(s), vStr(by)]));

describe('VBScript.RegExp', () => {
	it('has VBScript defaults and coerces its properties', () => {
		const re = createRegExp(createSession());
		expect(re.typeName()).toBe('RegExp');
		expect(re.get('Pattern', [])).toEqual(vStr(''));
		expect(re.get('Global', [])).toEqual(vBool(false));
		re.let('Global', [], vInt(1));
		expect(re.get('Global', [])).toEqual(vBool(true));
		expect(code(() => re.let('Global', [], vStr('yes')))).toBe(13);
		expect(code(() => re.let('Global', [], NULL))).toBe(13);
		expect(code(() => re.let('Pattern', [], NULL))).toBe(13);
		expect(code(() => re.get('Test', [NULL]))).toBe(13);
		expect(code(() => re.get('Test', []))).toBe(450);
		expect(re.get('Test', [EMPTY])).toEqual(vBool(true));
	});

	it('executes, with Global, IgnoreCase and SubMatches', () => {
		expect(matches(regExp('\\d+', 'g'), 'a1 b22 c333')).toEqual(['1@1', '22@4', '333@8']);
		expect(matches(regExp('\\d+'), 'a1 b22')).toEqual(['1@1']);
		expect(matches(regExp('B+', 'gi'), 'abBc')).toEqual(['bB@1']);
		const m = obj(obj(regExp('(a)|(b)').get('Execute', [vStr('b')])).get('', [vInt(0)]));
		const subs = obj(m.get('SubMatches', []));
		expect(subs.get('', [vInt(0)])).toEqual(EMPTY);
		expect(m.get('SubMatches', [vInt(1)])).toEqual(vStr('b'));
		expect(code(() => subs.get('', [vInt(2)]))).toBe(5);
		expect(code(() => m.let('Value', [], vStr('x')))).toBe(450);
	});

	it('steps past empty matches by one code unit', () => {
		expect(matches(regExp('a*', 'g'), 'baaac')).toEqual(['@0', 'aaa@1', '@4', '@5']);
		expect(replace(regExp('', 'g'), 'abc', '-')).toBe('-a-b-c-');
		expect(matches(regExp('', 'g'), u(0xd83d) + u(0xde00))).toHaveLength(3);
	});

	it('replaces with $ references as VBScript does', () => {
		const re = regExp('(a)(b)', 'g');
		expect(replace(re, 'xab', "$2$1|$&|$`|$'|$$|$0|$3|$10|$01|$")).toBe('xba|ab|x||$|$0|$3|a0|a|$');
		expect(replace(regExp('(x)?b'), 'ab', '[$1]')).toBe('a[]');
		expect(replace(regExp('a', 'i'), 'bAnana', 'o')).toBe('bonana');
	});

	it('reads ".", \\s and line ends as VBScript does', () => {
		expect(regExp('a.b').get('Test', [vStr('a\rb')])).toEqual(vBool(true));
		expect(regExp('a.b').get('Test', [vStr('a\nb')])).toEqual(vBool(false));
		expect(regExp('\\s').get('Test', [vStr(u(0xa0))])).toEqual(vBool(false));
		expect(matches(regExp('^\\w', 'gm'), 'a\rb' + u(0x2028) + 'c')).toEqual(['a@0', 'b@2', 'c@4']);
	});

	it('folds case with its own table', () => {
		expect(foldUnit(0x130)).toBe(0x49);
		expect(foldUnit(0x69)).toBe(0x49);
		expect(foldUnit(0x212a)).toBe(0x212a);
		expect(foldUnit(0x3c2)).toBe(0x3c2);
		expect(foldText(u(0x3c3) + u(0x3a3))).toBe(u(0x3a3) + u(0x3a3));
		expect(regExp('i', 'i').get('Test', [vStr(u(0x130))])).toEqual(vBool(true));
		expect(regExp('k', 'i').get('Test', [vStr(u(0x212a))])).toEqual(vBool(false));
		expect(regExp('[^a]', 'i').get('Test', [vStr('A')])).toEqual(vBool(false));
		expect(matches(regExp('(h)\\1', 'gi'), 'xHh')).toEqual(['Hh@1']);
	});

	it('raises VBScript syntax errors when the pattern is used', () => {
		const cases: [string, number][] = [
			['(?<=a)b', 5017],
			['(?<n>a)', 5017],
			['(?i)a', 5017],
			['a)', 5017],
			['a{2,1}', 5017],
			['a\\', 5017],
			['[\\', 5017],
			['a**', 5018],
			['*a', 5018],
			['^*', 5018],
			['{1}', 5018],
			['[a', 5019],
			['[]', 5019],
			['(a', 5020],
			['[z-a]', 5021],
			['[a-\\d]', 5021],
		];
		for (const [p, n] of cases) {
			const re = regExp(p);
			expect([p, code(() => re.get('Test', [vStr('a')]))]).toEqual([p, n]);
		}
		expect(error(() => parsePattern('('))?.description).toBe(
			'Application-defined or object-defined error',
		);
	});

	it('reads literals VBScript reads literally', () => {
		expect(matches(regExp('a{x}'), 'a{x}')).toEqual(['a{x}@0']);
		expect(matches(regExp('[]a]'), ']')).toEqual([']@0']);
		expect(matches(regExp('\\p{L}'), 'p{L}')).toEqual(['p{L}@0']);
		expect(matches(regExp('(a)\\10'), 'aa0')).toEqual(['aa0@0']);
		expect(matches(regExp('\\1(a)'), '\u0001a')).toEqual(['\u0001a@0']);
		expect(matches(regExp('(a)\\101'), 'aA')).toEqual(['aA@0']);
	});

	it('keeps captures from earlier rounds and accepts an empty last round', () => {
		const groups = (pattern: string, subject: string) => {
			const { root: _, groups: n } = parsePattern(pattern);
			const [m] = findMatches(
				compilePattern(pattern, { ignoreCase: false, multiLine: false }),
				subject,
				false,
				makeEnv(),
			);
			expect(m?.groups).toHaveLength(n);
			return [m?.value, ...(m?.groups ?? [])];
		};
		expect(groups('(?:(a)|b)+', 'ab')).toEqual(['ab', 'a']);
		expect(groups('((a)|b)+', 'ab')).toEqual(['ab', 'b', 'a']);
		expect(groups('(?:(a)?b)+', 'abb')).toEqual(['abb', 'a']);
		expect(groups('(z)((a+)?(b+)?(c))*', 'zaacbbbcac')).toEqual([
			'zaacbbbcac',
			'z',
			'ac',
			'a',
			'bbb',
			'c',
		]);
		expect(groups('(a*)*', 'b')).toEqual(['', '']);
		expect(groups('(a*)*', 'aab')).toEqual(['aa', '']);
		expect(groups('(?:|a)*', 'aa')).toEqual(['']);
		expect(groups('(?:|a)*b', 'aab')).toEqual(['aab']);
		expect(groups('(a*)?', 'b')).toEqual(['', '']);
		expect(groups('(a+)+', 'aa')).toEqual(['aa', 'aa']);
	});

	// "The value of x must be in the range of A-Z or a-z. If not, c is assumed to be a literal 'c'
	// character." (Regular Expression Syntax, Microsoft's scripting reference.)
	it('reads \\c without a letter after it as a literal c', () => {
		const matches = (pattern: string, subject: string): boolean =>
			testPattern(
				compilePattern(`^(?:${pattern})$`, { ignoreCase: false, multiLine: false }),
				subject,
				makeEnv(),
			);
		expect(matches('\\c1', 'c1')).toBe(true);
		expect(matches('\\c1', '\\c1')).toBe(false);
		expect(matches('a\\c', 'ac')).toBe(true);
		expect(matches('[\\c_]+', 'c_')).toBe(true);
		expect(matches('[\\c_]', '\\')).toBe(false);
		expect(matches('\\cM\\cj', '\r\n')).toBe(true);
	});

	// Captured from desktop Excel 16.0's VBScript.RegExp: a group keeps its previous round's
	// capture until it closes again, so a back reference to an enclosing group inside a repetition
	// sees the prior iteration's capture (or nothing on the first round).
	it('matches self-referential back references inside repetitions as Excel does', () => {
		const check = (pattern: string, subject: string, ignoreCase = false) => {
			const [m] = findMatches(
				compilePattern(pattern, { ignoreCase, multiLine: false }),
				subject,
				false,
				makeEnv(),
			);
			return m ? [m.value, ...m.groups] : null;
		};
		expect(check('(a\\1)+', 'aaa')).toEqual(['aaa', 'aa']);
		expect(check('(a\\1)+', 'aaaa')).toEqual(['aaa', 'aa']);
		expect(check('(a\\1)+', 'aaaaaa')).toEqual(['aaaaaa', 'aaa']);
		expect(check('^(a\\1)+$', 'a')).toEqual(['a', 'a']);
		expect(check('^(a\\1)+$', 'aa')).toBeNull();
		expect(check('^(a\\1)+$', 'aaa')).toEqual(['aaa', 'aa']);
		expect(check('^(a\\1)+$', 'aaaa')).toBeNull();
		expect(check('^(a\\1)+$', 'aaaaaa')).toEqual(['aaaaaa', 'aaa']);
		expect(check('^(a|\\1b)+$', 'aab')).toEqual(['aab', 'ab']);
		expect(check('^(a|\\1b)+$', 'aababb')).toEqual(['aababb', 'abb']);
		expect(check('^(a|\\1b)+$', 'aaab')).toEqual(['aaab', 'ab']);
		expect(check('^(\\1a|b)+$', 'bba')).toEqual(['bba', 'ba']);
		expect(check('^(\\1a|b)+$', 'bbabaa')).toEqual(['bbabaa', 'baa']);
		expect(check('(a(\\1)b)+', 'abab')).toEqual(['ab', 'ab', '']);
		expect(check('(a(\\1)b)+', 'abaabb')).toEqual(['abaabb', 'aabb', 'ab']);
		expect(check('((a)\\1)+', 'aa')).toEqual(['a', 'a', 'a']);
		expect(check('((a)\\1)+', 'aaa')).toEqual(['aaa', 'aa', 'a']);
		expect(check('((\\1)a)+', 'aaa')).toEqual(['aaa', 'aa', 'a']);
		expect(check('(\\1)+', 'a')).toEqual(['', '']);
		expect(check('(a|\\1)+', 'aaaa')).toEqual(['aaaa', 'a']);
		expect(check('^(a\\1?)+$', 'aaaa')).toEqual(['aaaa', 'a']);
		expect(check('^(a\\1?)+$', 'aaaaa')).toEqual(['aaaaa', 'a']);
		expect(check('^(a\\1)+$', 'aAAaAa', true)).toEqual(['aAAaAa', 'aAa']);
		expect(check('((a\\1)+)+', 'aaaaaa')).toEqual(['aaaaaa', 'aaaaaa', 'a']);
		expect(check('^(a(\\1b)?)+$', 'aab')).toBeNull();
		expect(check('^(a(\\1b)?)+$', 'aaab')).toEqual(['aaab', 'aab', 'ab']);
		expect(check('^(\\1?a)+$', 'aaaa')).toEqual(['aaaa', 'a']);
		expect(check('^(\\1?a)+?$', 'aaaa')).toEqual(['aaaa', 'a']);
		expect(check('(a\\1)', 'aa')).toEqual(['a', 'a']);
		expect(check('(a|\\1b)+', 'aab')).toEqual(['aa', 'a']);
		expect(check('^((a|\\1b))+?$', 'aababb')).toEqual(['aababb', 'abb', 'abb']);
		expect(check('^(a(?=\\1)b|\\1a|a)+$', 'aa')).toEqual(['aa', 'a']);
	});

	// Observed on desktop Excel 16.0's VBScript.RegExp: $_ expands to the entire subject and $+
	// expands to the last capturing group (or the match itself when the pattern has no groups).
	it('expands $_ and $+ in Replace as VBScript.RegExp does', () => {
		expect(regExp('(a)(b)?', 'g').get('Replace', [vStr('xaby'), vStr('[$+|$_]')])).toEqual(
			vStr('x[b|xaby]y'),
		);
		expect(regExp('(a)(b)?', 'g').get('Replace', [vStr('xay'), vStr('[$+|$_]')])).toEqual(
			vStr('x[|xay]y'),
		);
		expect(regExp('b', 'g').get('Replace', [vStr('abc'), vStr('[$+]')])).toEqual(vStr('a[b]c'));
		expect(regExp('(a)|(b)', 'g').get('Replace', [vStr('ab'), vStr('[$+]')])).toEqual(
			vStr('[][b]'),
		);
	});

	it('respects the collection and string limits', () => {
		expect(
			code(() => regExp('a', 'g', { maxCollectionItems: 2 }).get('Execute', [vStr('aaa')])),
		).toBe(7);
		const big = regExp('a', 'g', { maxStringLength: 10 });
		expect(code(() => big.get('Replace', [vStr('aaaa'), vStr('xyz')]))).toBe(14);
	});
});
