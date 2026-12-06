import { describe, expect, it } from 'vitest';
import { printLine } from './debug';
import { VbaRuntimeError } from './errors';
import { curDir, kill, openFile } from './filesystem';
import { createObject, doEvents, environ, inputBox, msgBox, shell } from './interaction';
import { EN_US } from './locale';
import { createSession } from './session';
import { EMPTY_STR, NULL, vDbl, vInt, vStr } from './value';

const failure = (f: () => unknown): string => {
	try {
		f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return `${e.number} ${e.description}`;
		throw e;
	}
	return 'none';
};

describe('Interaction', () => {
	it('reports MsgBox and InputBox honestly without a host UI', () => {
		const s = createSession();
		expect(failure(() => msgBox(s, vStr('hi')))).toBe(
			'445 MsgBox is not supported in this environment',
		);
		expect(failure(() => inputBox(s, vStr('hi')))).toBe(
			'445 InputBox is not supported in this environment',
		);
	});

	it('delegates MsgBox and InputBox to the host, synchronously or not', async () => {
		const calls: unknown[] = [];
		const s = createSession({
			ui: {
				msgBox: (prompt, buttons, title) => {
					calls.push([prompt, buttons, title]);
					return Promise.resolve(6);
				},
				inputBox: () => null,
			},
		});
		expect(await msgBox(s, vStr('Save?'), vInt(4), vStr('Book'))).toEqual(vInt(6));
		expect(calls).toEqual([['Save?', 4, 'Book']]);
		expect(inputBox(s, vStr('Name?'))).toEqual(EMPTY_STR);
	});

	it('exposes only the environment the host chooses', () => {
		expect(environ(createSession(), vStr('PATH'))).toEqual(EMPTY_STR);
		const s = createSession({ environ: (n) => (n === 'USER' ? 'ann' : undefined) });
		expect(environ(s, vStr('USER'))).toEqual(vStr('ann'));
		expect(environ(s, vInt(1))).toEqual(EMPTY_STR);
		expect(failure(() => environ(s, vInt(0)))).toBe('5 Invalid procedure call or argument');
	});

	it('names what the sandbox cannot do', async () => {
		expect(failure(() => shell())).toBe('445 Shell is not supported in this environment');
		expect(failure(() => createObject(vStr('Scripting.FileSystemObject')))).toMatch(/^429 /);
		expect(failure(() => kill())).toBe('445 Kill is not supported in this environment');
		expect(failure(() => curDir())).toMatch(/^445 /);
		expect(failure(() => openFile())).toMatch(/^445 Open/);
		expect(await doEvents()).toEqual(vInt(0));
	});
});

describe('Debug.Print layout', () => {
	it('pads numbers and uses 14-column print zones', () => {
		expect(printLine([{ value: vInt(5) }, { sep: ';' }, { value: vInt(-3) }], EN_US).text).toBe(
			' 5 -3 ',
		);
		expect(printLine([{ value: vStr('a') }, { sep: ',' }, { value: vStr('b') }], EN_US).text).toBe(
			`a${' '.repeat(13)}b`,
		);
		expect(printLine([{ value: NULL }, { spc: 2 }, { value: vDbl(1.5) }], EN_US).text).toBe(
			'Null   1.5 ',
		);
		expect(printLine([{ value: vStr('x') }, { sep: ';' }], EN_US).newline).toBe(false);
		expect(printLine([{ tab: 5 }, { value: vStr('y') }], EN_US).text).toBe('    y');
	});
});
