import { describe, expect, it } from 'vitest';
import { VbaRuntimeError } from '../errors';
import type { VbaObject } from '../host';
import { makeLimits } from '../limits';
import { createSession } from '../session';
import { EMPTY, NULL, vBool, vInt, vStr, type Value } from '../value';
import { createRegExp } from './regexp';
import { foldText, foldUnit } from './regexp-fold';
import { parsePattern } from './regexp-syntax';
import { compilePattern } from './regexp-translate';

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

	it('refuses what JavaScript would match differently', () => {
		const refused = [
			'(?:(a)|b)+',
			'((a)|b)+',
			'(?:(a)?b)+',
			'(z)((a+)?(b+)?(c))*',
			'(a*)*',
			'(a*)+',
			'(?:|a)*',
			'(a|)*',
			'(a*)?',
			'(a\\1)+',
			'\\c1',
			'\\c',
			'[\\c_]',
		];
		for (const p of refused) {
			const e = error(() => compilePattern(p, { ignoreCase: false, multiLine: false }));
			expect([p, e?.number]).toEqual([p, 445]);
			expect(e?.description).toMatch(/not supported in this environment$/);
		}
		const allowed = ['(a)+', '(a|b)+', '(?:(a)b)+', '(?=a)*', '(\\w)\\1*', '(a*){2}', '(?:a*b)*'];
		for (const p of allowed)
			expect(
				error(() => compilePattern(p, { ignoreCase: false, multiLine: false })),
			).toBeUndefined();
	});

	it('respects the collection and string limits', () => {
		expect(
			code(() => regExp('a', 'g', { maxCollectionItems: 2 }).get('Execute', [vStr('aaa')])),
		).toBe(7);
		const big = regExp('a', 'g', { maxStringLength: 10 });
		expect(code(() => big.get('Replace', [vStr('aaaa'), vStr('xyz')]))).toBe(14);
	});
});
