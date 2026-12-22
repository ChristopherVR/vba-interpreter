import { describe, expect, it } from 'vitest';
import { printLine } from './debug';
import { VbaRuntimeError } from './errors';
import { makeEnv } from './env';
import { curDir, kill, fileOpen } from './filesystem';
import { collectionObject } from './collection';
import type { VbaObject } from './host';
import { hostClass } from './host-class';
import {
	callByName,
	choose,
	createObject,
	doEvents,
	environ,
	inputBox,
	msgBox,
	partition,
	shell,
} from './interaction';
import { makeLimits } from './limits';
import { createSession } from './session';
import { EMPTY, EMPTY_STR, NOTHING, NULL, vDbl, vInt, vLLng, vObj, vStr } from './value';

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
	// Observed in native Excel 16.0 with the repository's capture-excel harness.
	it('converts Choose indices to Single before truncation', () => {
		const choices = [vStr('a'), vStr('b')];
		expect(choose(vDbl(1.99999), choices)).toEqual(vStr('a'));
		expect(choose(vDbl(1.99999999), choices)).toEqual(vStr('b'));
		expect(choose(vDbl(0.99999999), choices)).toEqual(vStr('a'));
	});

	it.each([1e40, -1e40])('raises Overflow for a Choose index outside Single: %s', (index) => {
		expect(failure(() => choose(vDbl(index), [vStr('a'), vStr('b')]))).toMatch(/^6 /);
	});
	it('reads each Partition default value once in argument order', () => {
		const calls: string[] = [];
		const make = hostClass<{ name: string; value: number }>({
			name: 'NumberSource',
			defaultMember: 'Value',
			members: {
				Value: {
					get: ({ name, value }) => {
						const alreadyRead = calls.includes(name);
						calls.push(name);
						return vDbl(alreadyRead ? 0 : value);
					},
				},
			},
		});
		const source = (name: string, value: number) => vObj(make({ name, value }));
		expect(
			partition(
				source('number', 19.5),
				source('start', 0),
				source('stop', 99),
				source('interval', 10),
			),
		).toEqual(vStr(' 20: 29'));
		expect(calls).toEqual(['number', 'start', 'stop', 'interval']);
		calls.length = 0;
		expect(
			partition(source('number', 5), NULL, source('stop', 99), source('interval', 10)),
		).toEqual(NULL);
		expect(calls).toEqual(['number']);
	});

	it('checks Partition display width even when signed end arithmetic wraps', () => {
		const start = vLLng(4_000_000_000_000_000_000n);
		const stop = vLLng(8_000_000_000_000_000_000n);
		const interval = vLLng(9_000_000_000_000_000_000n);
		const env = makeEnv({ limits: makeLimits({ maxStringLength: 39 }) });
		expect(failure(() => partition(start, start, stop, interval, env))).toMatch(/^14 /);
		expect(partition(start, start, stop, interval)).toEqual(
			vStr('4000000000000000000:-5446744073709551617'),
		);
	});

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
		expect(failure(() => shell(createSession(), vStr('x')))).toBe(
			'445 Shell is not supported in this environment',
		);
		expect(failure(() => createObject(createSession(), vStr('Excel.Application')))).toMatch(
			/^429 /,
		);
		const sandbox = createSession();
		expect(failure(() => kill(sandbox, vStr('a.txt')))).toBe(
			'445 Kill is not supported in this environment',
		);
		expect(failure(() => curDir(sandbox))).toMatch(/^445 /);
		expect(failure(() => fileOpen(sandbox, vStr('a.txt'), 'Input', null, vInt(1)))).toMatch(
			/^445 Open/,
		);
		expect(await doEvents()).toEqual(vInt(0));
	});
});

describe('Debug.Print layout', () => {
	it('pads numbers and uses 14-column print zones', () => {
		expect(printLine([{ value: vInt(5) }, { sep: ';' }, { value: vInt(-3) }]).text).toBe(' 5 -3 ');
		expect(printLine([{ value: vStr('a') }, { sep: ',' }, { value: vStr('b') }]).text).toBe(
			`a${' '.repeat(13)}b`,
		);
		expect(printLine([{ value: NULL }, { spc: 2 }, { value: vDbl(1.5) }]).text).toBe('Null   1.5 ');
		expect(printLine([{ value: vStr('x') }, { sep: ';' }]).newline).toBe(false);
		expect(printLine([{ tab: 5 }, { value: vStr('y') }]).text).toBe('    y');
	});
});

describe('review regressions: CallByName and Print', () => {
	it('CallByName with vbLet or vbSet returns Empty', async () => {
		const c = collectionObject();
		const host: VbaObject = { ...c, let: () => undefined, set: () => undefined };
		expect(await callByName(vObj(host), vStr('Item'), vInt(4), [vInt(1)])).toEqual(EMPTY);
		expect(await callByName(vObj(host), vStr('Item'), vInt(8), [NOTHING])).toEqual(EMPTY);
	});

	it('a Tab to a column already passed starts a new line, as Print # does in Office', () => {
		expect(printLine([{ value: vStr('abcdef') }, { tab: 3 }, { value: vStr('x') }]).text).toBe(
			'abcdef\r\n  x',
		);
		expect(printLine([{ value: vStr('abc') }, { tab: 4 }, { value: vStr('x') }]).text).toBe('abcx');
		expect(printLine([{ value: vStr('abc') }, { tab: 3 }, { value: vStr('x') }]).text).toBe(
			'abc\r\n  x',
		);
	});
});
