import { describe, expect, it } from 'vitest';
import { add } from './arith';
import { scalar } from './coerce';
import { collectionObject } from './collection';
import { onError, onErrorState, resume, setOnError, ErrObject } from './err-object';
import { VbaAbort, VbaRuntimeError, errorMessage, toVbaError } from './errors';
import { enumerateObject, resolveDefault, sameObject, type VbaObject } from './host';
import { isEmpty, isError, isNumeric, isObject, typeName, varType } from './information';
import { callByName } from './interaction';
import { tempRef } from './ref';
import { createTestApp } from './test-host';
import { EMPTY, NOTHING, vBool, vDbl, vErr, vInt, vLng, vObj, vStr, type Value } from './value';

const code = async (f: () => unknown): Promise<number | undefined> => {
	try {
		await f();
	} catch (e) {
		if (e instanceof VbaRuntimeError) return e.number;
		throw e;
	}
	return undefined;
};

describe('host object protocol', () => {
	it('dispatches case-insensitively and raises 438 for unknown members', async () => {
		const { app } = createTestApp('Book');
		expect(await app.get('NAME', [])).toEqual(vStr('Book'));
		await app.let('cells', [vInt(1), vInt(2)], vStr('x'));
		expect(await app.get('Cells', [vInt(1), vInt(2)])).toEqual(vStr('x'));
		expect(await code(() => app.get('Nope', []))).toBe(438);
		expect(await code(() => app.let('Add', [], vInt(1)))).toBe(383);
	});

	it('places named arguments and rejects unknown names', async () => {
		const { app } = createTestApp();
		const named = new Map<string, Value>([['b', vInt(5)]]);
		expect(await app.get('Add', [vInt(1)], named)).toEqual({ vt: 5, v: 6 });
		expect(await code(() => app.get('Add', [], new Map([['zz', vInt(1)]])))).toBe(448);
	});

	it('uses the default member in operators, and refuses an unresolved async one', async () => {
		const { app } = createTestApp('7');
		expect(add(vObj(app), vInt(1))).toEqual({ vt: 5, v: 8 });
		expect(await code(() => scalar(NOTHING))).toBe(91);
		expect(await resolveDefault(vObj(app))).toEqual(vStr('7'));
	});

	it('compares identity through wrappers with Is', async () => {
		const { app } = createTestApp();
		const again = (await app.get('Me', [])) as Value;
		expect(sameObject(vObj(app), again)).toBe(true);
		expect(sameObject(vObj(app), vObj(createTestApp().app))).toBe(false);
		expect(sameObject(NOTHING, NOTHING)).toBe(true);
		expect(await code(() => sameObject(vInt(1), NOTHING))).toBe(424);
	});

	it('raises events into user code with ByRef arguments', async () => {
		const { app } = createTestApp();
		const seen: string[] = [];
		const off = app.connect?.({
			fire(_source, event, args) {
				seen.push(event);
				args[1]?.set({ vt: 11, v: true });
			},
		});
		expect(await app.call('Change', [vInt(1)])).toEqual({ vt: 11, v: true });
		off?.();
		expect(await app.call('Change', [vInt(1)])).toEqual({ vt: 11, v: false });
		expect(seen).toEqual(['Changed']);
	});

	it('enumerates For Each and calls by name', async () => {
		const { app } = createTestApp();
		await app.let('Cells', [vInt(1), vInt(1)], vInt(4));
		expect([...(enumerateObject(app) as Iterable<Value>)]).toEqual([vInt(4)]);
		expect(await callByName(vObj(app), vStr('Add'), vInt(2), [vInt(2), vInt(3)])).toEqual({
			vt: 5,
			v: 5,
		});
		await callByName(vObj(app), vStr('Name'), vInt(4), [vStr('New')]);
		expect(await app.get('Name', [])).toEqual(vStr('New'));
		expect(await callByName(vObj(app), vStr('Later'), vInt(2), [vInt(9)])).toEqual(vInt(9));
	});

	it('enumerates a Collection from a snapshot', () => {
		const c = collectionObject();
		c.call('Add', [vInt(1)]);
		c.call('Add', [vInt(2)]);
		const seen: Value[] = [];
		for (const v of enumerateObject(c) as Iterable<Value>) {
			seen.push(v);
			c.call('Remove', [vInt(1)]);
		}
		expect(seen).toEqual([vInt(1), vInt(2)]);
	});
});

describe('Err and On Error', () => {
	it('raises with defaults and keeps earlier properties', async () => {
		const err = new ErrObject('Proj');
		expect(await code(() => err.raise(vInt(5)))).toBe(5);
		expect([err.description, err.source]).toEqual(['Invalid procedure call or argument', 'Proj']);
		expect(await code(() => err.raise(vLng(vbObjectError + 1), undefined, vStr('custom')))).toBe(
			vbObjectError + 1,
		);
		expect(err.description).toBe('custom');
		expect(await code(() => err.raise(vInt(0)))).toBe(5);
		err.clear();
		expect([err.number, err.description]).toEqual([0, '']);
	});

	it('maps JS failures and never traps aborts', () => {
		expect(toVbaError(new RangeError('Maximum call stack size exceeded'))).toMatchObject({
			number: 28,
		});
		expect(toVbaError(new TypeError('boom'))).toMatchObject({ number: 51 });
		const state = onErrorState();
		const err = new ErrObject();
		state.mode = 'next';
		expect(onError(state, err, new VbaRuntimeError(11))).toBe('next');
		expect(err.number).toBe(11);
		expect(onError(state, err, new VbaAbort('limit'))).toBe('propagate');
		state.mode = 'label';
		expect(onError(state, err, new VbaRuntimeError(6))).toBe('handler');
		expect(onError(state, err, new VbaRuntimeError(7))).toBe('propagate');
		resume(state, err);
		expect(err.number).toBe(0);
		expect(() => resume(state, err)).toThrow(VbaRuntimeError);
		expect(errorMessage(20)).toBe('Resume without error');
	});

	it('passes ByRef temporaries to handlers', () => {
		const r = tempRef(vInt(1));
		r.set(vInt(2));
		expect(r.get()).toEqual(vInt(2));
	});
});

const vbObjectError = -2147221504;

describe('review regressions: host objects and Err', () => {
	it('an async default member on a synchronous path aborts without starting the call', async () => {
		let calls = 0;
		const host: VbaObject = {
			typeName: () => 'Async',
			async: true,
			get: () => {
				calls++;
				return Promise.resolve(vInt(1));
			},
			let: () => undefined,
			set: () => undefined,
			call: () => vInt(0),
		};
		expect(() => scalar(vObj(host))).toThrow(VbaAbort);
		expect(calls).toBe(0);
		const sneaky: VbaObject = {
			...host,
			async: false,
			get: () => Promise.reject(new Error('late')),
		};
		const thrown = (() => {
			try {
				scalar(vObj(sneaky));
			} catch (e) {
				return e;
			}
			return undefined;
		})();
		expect(thrown).toBeInstanceOf(VbaAbort);
		expect((thrown as VbaAbort).reason).toBe('internal');
		await new Promise((r) => setTimeout(r, 0));
	});

	it('Information functions read a default member; TypeName and IsObject do not', () => {
		const range = (value: Value): VbaObject => ({
			typeName: () => 'Range',
			get: (name) => (name === '' ? value : vInt(0)),
			let: () => undefined,
			set: () => undefined,
			call: () => value,
		});
		expect(isEmpty(vObj(range(EMPTY)))).toEqual(vBool(true));
		expect(varType(vObj(range(EMPTY)))).toEqual(vLng(0));
		expect(varType(vObj(range(vDbl(5))))).toEqual(vLng(5));
		expect(isNumeric(vObj(range(vStr('12'))))).toEqual(vBool(true));
		expect(isError(vObj(range(vErr(2042))))).toEqual(vBool(true));
		expect(typeName(vObj(range(vDbl(5))))).toEqual(vStr('Range'));
		expect(isObject(vObj(range(vDbl(5))))).toEqual(vBool(true));
	});

	it('Err.Raise rounds half to even, checks its range and keeps earlier text', async () => {
		const err = new ErrObject('VBAProject');
		expect(await code(() => err.raise(vDbl(6.6)))).toBe(7);
		expect(await code(() => err.raise(vLng(65_536)))).toBe(5);
		err.clear();
		err.description = 'custom';
		expect(await code(() => err.raise(vInt(1000)))).toBe(1000);
		expect(err.description).toBe('custom');
		err.clear();
		err.source = '';
		const raised = (() => {
			try {
				err.raise(vInt(5));
			} catch (e) {
				return e;
			}
			return undefined;
		})();
		// Trapping the raised error (as On Error does) keeps the empty Source set on purpose.
		err.capture(raised);
		expect(err.source).toBe('');
		err.clear();
		expect(await code(() => err.raise(vLng(0x800a000d | 0)))).toBe(13);
		err.clear();
		expect(await code(() => err.raise(vLng(vbObjectError + 1000)))).toBe(vbObjectError + 1000);
		expect(err.description).toBe('Automation error');
	});

	it('On Error statements clear Err; GoTo -1 ends the active handler', () => {
		const state = onErrorState();
		const err = new ErrObject();
		setOnError(state, err, 'label', 'h');
		expect(onError(state, err, new VbaRuntimeError(11))).toBe('handler');
		setOnError(state, err, 'next');
		expect(err.number).toBe(0);
		// Inside an active handler a new error still propagates (Office: oe.inhandler is 13).
		expect(onError(state, err, new VbaRuntimeError(13))).toBe('propagate');
		setOnError(state, err, 'reset');
		setOnError(state, err, 'next');
		expect(onError(state, err, new VbaRuntimeError(13))).toBe('next');
		expect(err.number).toBe(13);
	});
});
