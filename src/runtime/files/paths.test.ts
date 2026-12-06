// Every path a program writes is resolved here before a platform sees it: hostile paths never
// reach a platform as anything but names under its root.
import { describe, expect, it } from 'vitest';
import { VbaRuntimeError } from '../errors';
import { childPath, displayPath, isValidName, resolvePath, wildcardMatcher } from './paths';

const at = (text: string, cwd: string[] = ['work']) => {
	try {
		return resolvePath(text, { drive: 'C', cwd });
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
};

describe('resolvePath', () => {
	it('resolves relative, rooted and drive paths with either slash', () => {
		expect(at('a.txt')).toEqual(['work', 'a.txt']);
		expect(at('sub/b.txt')).toEqual(['work', 'sub', 'b.txt']);
		expect(at('\\data\\c.txt')).toEqual(['data', 'c.txt']);
		expect(at('C:\\data\\c.txt')).toEqual(['data', 'c.txt']);
		expect(at('c:/data/c.txt')).toEqual(['data', 'c.txt']);
		expect(at('C:d.txt')).toEqual(['work', 'd.txt']);
		expect(at('.\\x\\.\\y')).toEqual(['work', 'x', 'y']);
		expect(at('..\\up.txt')).toEqual(['up.txt']);
		expect(at('C:\\')).toEqual([]);
	});

	it('never leaves the root', () => {
		expect(at('..\\..\\etc\\passwd')).toBe(76);
		expect(at('C:\\..\\x')).toBe(76);
		expect(at('\\..\\..\\x')).toBe(76);
		expect(at('a\\..\\..\\..\\x')).toBe(76);
	});

	it('refuses other drives, UNC and device namespace paths', () => {
		expect(at('D:\\x.txt')).toBe(68);
		expect(at('\\\\server\\share\\x')).toBe(52);
		expect(at('//server/share/x')).toBe(52);
		expect(at('\\\\?\\C:\\x')).toBe(52);
		expect(at('\\\\.\\PhysicalDrive0')).toBe(52);
	});

	it('refuses device names, stream names, reserved characters and aliasing names', () => {
		for (const name of [
			'CON',
			'nul',
			'NUL.txt',
			'aux.log',
			'com1',
			'LPT9.x',
			'conin$',
			'COM\u00b9',
		])
			expect(at(name)).toBe(52);
		expect(at('a.txt:secret')).toBe(52);
		expect(at('a.txt::$DATA')).toBe(52);
		expect(at('a.txt.')).toBe(52);
		expect(at('a.txt ')).toBe(52);
		expect(at('a\u0000b')).toBe(52);
		expect(at('a<b')).toBe(52);
		expect(at('a|b')).toBe(52);
		expect(at('a*b')).toBe(52);
		expect(at('')).toBe(52);
		expect(at('x'.repeat(300))).toBe(52);
		// Names that only look like devices are fine.
		expect(at('console.txt')).toEqual(['work', 'console.txt']);
		expect(at('com10')).toEqual(['work', 'com10']);
	});

	it('allows wildcards only in the last name of a pattern', () => {
		expect(resolvePath('logs\\*.txt', { drive: 'C', cwd: [], wildcards: true })).toEqual([
			'logs',
			'*.txt',
		]);
		expect(() => resolvePath('*\\a.txt', { drive: 'C', cwd: [], wildcards: true })).toThrow(
			VbaRuntimeError,
		);
	});

	it('shows paths on the program drive', () => {
		expect(displayPath([], 'C')).toBe('C:\\');
		expect(displayPath(['a', 'b.txt'], 'd')).toBe('D:\\a\\b.txt');
	});

	it('resolves from a folder given as the base (Folder.CreateTextFile, Folders.Add)', () => {
		const from = (text: string) => at(text, ['data', 'sub']);
		expect(from('new.txt')).toEqual(['data', 'sub', 'new.txt']);
		expect(from('..\\..\\escape.txt')).toEqual(['escape.txt']);
		expect(from('..\\..\\..\\escape.txt')).toBe(76);
		expect(from('x\\..\\..\\..\\..\\up.txt')).toBe(76);
		expect(from('C:\\abs.txt')).toEqual(['abs.txt']);
		for (const name of ['CON', 'a.txt:ads', 'trail.', 'trail ', '*?', 'a|b', '\\\\srv\\share'])
			expect([name, from(name)]).toEqual([name, 52]);
		expect(from('D:\\x.txt')).toBe(68);
	});

	it('refuses a path longer than Windows allows', () => {
		expect(at(`${'a'.repeat(200)}\\${'b'.repeat(60)}`)).toBe(52);
		expect(at(`${'a'.repeat(200)}\\${'b'.repeat(40)}`)).toEqual([
			'work',
			'a'.repeat(200),
			'b'.repeat(40),
		]);
	});
});

describe('names the runtime builds', () => {
	const child = (folder: string[], name: string) => {
		try {
			return childPath(folder, name);
		} catch (e) {
			if (e instanceof VbaRuntimeError) return e.number;
			throw e;
		}
	};

	it('checks a name added to a folder as the program wrote it', () => {
		expect(child(['a'], 'b.txt')).toEqual(['a', 'b.txt']);
		for (const name of ['..', '.', 'CON', 'nul.txt', 'a:b', 'a.', 'a\\b', 'a/b', '*', ''])
			expect([name, child(['a'], name)]).toEqual([name, 52]);
		expect(child(['x'.repeat(250)], 'y'.repeat(10))).toBe(52);
	});

	it('hides listed names a platform must not receive', () => {
		expect(isValidName('report.txt')).toBe(true);
		for (const name of ['CON', 'a:b', 'trail.', '..', 'a\\b', 'x'.repeat(256)])
			expect([name, isValidName(name)]).toEqual([name, false]);
	});
});

describe('wildcardMatcher', () => {
	it('matches as Windows does, without case', () => {
		expect(wildcardMatcher('*.TXT')('a.txt')).toBe(true);
		expect(wildcardMatcher('a?.txt')('ab.txt')).toBe(true);
		expect(wildcardMatcher('a?.txt')('a.txt')).toBe(false);
		expect(wildcardMatcher('*.*')('noext')).toBe(true);
		expect(wildcardMatcher('a+b(1).txt')('a+b(1).txt')).toBe(true);
		expect(wildcardMatcher('a+b(1).txt')('aab(1).txt')).toBe(false);
	});
});
