// VBA.Interaction ([MS-VBAL] 6.1.2.8): IIf, Choose, Switch, Partition, Environ, CallByName,
// MsgBox, InputBox, DoEvents, and honest errors for what a sandboxed runtime cannot do (Shell,
// SendKeys, AppActivate, CreateObject/GetObject of external servers, the registry settings).
import { scalar, toDbl, toLng, toStr } from './coerce';
import { VbaRuntimeError, notSupported } from './errors';
import type { MaybePromise } from './host';
import { cond } from './logical';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { checkStringLength } from './limits';
import { type VbaSession } from './session';
import { EMPTY, EMPTY_STR, NULL, vInt, vObj, vStr, type Value, given } from './value';
import { BUILTIN_OBJECTS } from './objects/index';

/** `IIf(expr, truePart, falsePart)`: both parts are already evaluated, as in VBA. */
export const iif = (
	expr: Value,
	truePart: Value,
	falsePart: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value => (cond(expr, env) ? truePart : falsePart);

/** `Choose(index, ...choices)`: Null when `index` is out of range; it is truncated toward zero. */
export function choose(index: Value, choices: readonly Value[], env: VbaEnv = DEFAULT_ENV): Value {
	const i = scalar(index);
	if (i.vt === 1) throw new VbaRuntimeError(94);
	const n = Math.trunc(toDbl(i, env));
	return choices[n - 1] ?? NULL;
}

/** `Switch(expr1, value1, ...)`: the value of the first true expression, else Null. */
export function switchOf(pairs: readonly Value[], env: VbaEnv = DEFAULT_ENV): Value {
	if (pairs.length % 2 !== 0) throw new VbaRuntimeError(5);
	for (let i = 0; i < pairs.length; i += 2) {
		if (cond(pairs[i] as Value, env)) return pairs[i + 1] as Value;
	}
	return NULL;
}

/** `Partition(number, start, stop, interval)`: the range label, e.g. " 10: 19". */
export function partition(
	number: Value,
	start: Value,
	stop: Value,
	interval: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	// Resolve each simple data value once: a default property getter can have side effects.
	const args = [number, start, stop, interval] satisfies [Value, Value, Value, Value];
	for (const index of [0, 1, 2, 3] as const) {
		const value = scalar(args[index]);
		if (value.vt === 1) return NULL;
		args[index] = value;
	}
	const [value, lower, upper, size] = args;
	const n = toLng(value, env);
	const lo = toLng(lower, env);
	const hi = toLng(upper, env);
	const step = toLng(size, env);
	if (lo < 0 || hi <= lo || step < 1) throw new VbaRuntimeError(5);
	const width = Math.max(String(hi + 1).length, String(lo - 1).length);
	const pad = (x: number): string => String(x).padStart(width, ' ');
	if (n < lo) return vStr(`${' '.repeat(width)}:${pad(lo - 1)}`);
	if (n > hi) return vStr(`${pad(hi + 1)}:${' '.repeat(width)}`);
	const first = lo + Math.floor((n - lo) / step) * step;
	const last = Math.min(first + step - 1, hi);
	return vStr(`${pad(first)}:${pad(last)}`);
}

/**
 * `Environ(name)` or `Environ(n)`: the host decides what is visible; by default nothing is, so
 * every name reads as "" (a program cannot read the machine's environment).
 */
export function environ(s: VbaSession, expr: Value): Value {
	const v = scalar(expr);
	if (v.vt === 1) throw new VbaRuntimeError(94);
	if (v.vt === 8) {
		const value: unknown = s.environ(v.v);
		if (typeof value !== 'string' || value === '') return EMPTY_STR;
		checkStringLength(value.length, s.limits);
		return vStr(value);
	}
	const n = toLng(v, s);
	if (n < 1 || n > 255) throw new VbaRuntimeError(5);
	return EMPTY_STR;
}

/** `vbMethod` (VbCallType): {@link callByName} calls a method. */
export const VB_METHOD = 1;
/** `vbGet` (VbCallType): {@link callByName} reads a property. */
export const VB_GET = 2;
/** `vbLet` (VbCallType): {@link callByName} assigns a property; the last argument is the value. */
export const VB_LET = 4;
/** `vbSet` (VbCallType): {@link callByName} sets an object property; the last argument is it. */
export const VB_SET = 8;

/** `CallByName(object, procName, callType, ...args)`. */
export function callByName(
	object: Value,
	procName: Value,
	callType: Value,
	args: readonly Value[],
	env: VbaEnv = DEFAULT_ENV,
): MaybePromise<Value> {
	if (object.vt !== 9) throw new VbaRuntimeError(424);
	if (object.v === null) throw new VbaRuntimeError(91);
	const o = object.v;
	const name = toStr(scalar(procName), env);
	switch (toLng(scalar(callType), env)) {
		case VB_METHOD:
			return o.call(name, args);
		case VB_GET:
			return o.get(name, args);
		case VB_LET: {
			const value = args.at(-1);
			if (!value) throw new VbaRuntimeError(450);
			return after(o.let(name, args.slice(0, -1), value));
		}
		case VB_SET: {
			const value = args.at(-1);
			if (!value || value.vt !== 9) throw new VbaRuntimeError(424);
			return after(o.set(name, args.slice(0, -1), value));
		}
		default:
			throw new VbaRuntimeError(5);
	}
}

/** Property Let and Set through CallByName return Empty, once the host has finished. */
const after = (r: MaybePromise<void>): MaybePromise<Value> =>
	r instanceof Promise ? r.then(() => EMPTY) : EMPTY;

/**
 * `MsgBox(prompt[, buttons[, title]])`: the `VbMsgBoxResult`. Without a host UI there is nobody to
 * answer, so it raises error 445 rather than pretending a button was pressed.
 */
export function msgBox(
	s: VbaSession,
	prompt: Value,
	buttons?: Value,
	title?: Value,
): MaybePromise<Value> {
	if (!s.ui) notSupported('MsgBox');
	const text = toStr(scalar(prompt), s);
	const style = given(buttons) ? toLng(scalar(buttons), s) : 0;
	const caption = given(title) ? toStr(scalar(title), s) : '';
	const r = s.ui.msgBox(text, style, caption);
	return r instanceof Promise ? r.then((n) => vInt(n)) : vInt(r);
}

/** `InputBox(prompt[, title[, default]])`: "" when cancelled. */
export function inputBox(
	s: VbaSession,
	prompt: Value,
	title?: Value,
	defaultText?: Value,
): MaybePromise<Value> {
	if (!s.ui) notSupported('InputBox');
	const text = toStr(scalar(prompt), s);
	const caption = given(title) ? toStr(scalar(title), s) : '';
	const initial = given(defaultText) ? toStr(scalar(defaultText), s) : '';
	const wrap = (answer: string | null): Value => (answer ? vStr(answer) : EMPTY_STR);
	const r = s.ui.inputBox(text, caption, initial);
	return r instanceof Promise ? r.then(wrap) : wrap(r);
}

/** `DoEvents`: yields to the host's event loop; resolves to 0 (no open forms). */
export function doEvents(): Promise<Value> {
	return new Promise((resolve) => setTimeout(() => resolve(vInt(0)), 0));
}

/** `Command()`: no command line in this environment. */
export const command = (): Value => EMPTY_STR;

/** VBA's `Shell` function. Always raises error 445: this environment cannot run it. */
export const shell = (): never => notSupported('Shell');
/** VBA's `SendKeys` statement. Always raises error 445: this environment cannot run it. */
export const sendKeys = (): never => notSupported('SendKeys');
/** VBA's `AppActivate` statement. Always raises error 445: this environment cannot run it. */
export const appActivate = (): never => notSupported('AppActivate');
/**
 * `CreateObject(class, [server])`: a class the platform registered, else a built-in one
 * (`Scripting.Dictionary`, `VBScript.RegExp`, `Scripting.FileSystemObject`). There is no COM:
 * any other ProgID raises 429, and a server name raises 462.
 */
export function createObject(s: VbaSession, cls: Value, server?: Value): Value {
	const name = toStr(scalar(cls), s);
	if (server !== undefined && given(server) && toStr(scalar(server), s) !== '')
		throw new VbaRuntimeError(462);
	const key = name.toLowerCase();
	const make = s.objectFactories.get(key) ?? BUILTIN_OBJECTS.get(key);
	if (!make) throw new VbaRuntimeError(429, `ActiveX component can't create object (${name})`);
	return vObj(make(s));
}

/** `GetObject(path, class)`: the platform's `getObject`, else error 429 (there is no COM). */
export function getObject(s: VbaSession, path?: Value, cls?: Value): MaybePromise<Value> {
	const get = s.platform.getObject;
	if (!get) throw new VbaRuntimeError(429);
	const p = path !== undefined && given(path) ? toStr(scalar(path), s) : '';
	const c = cls !== undefined && given(cls) ? toStr(scalar(cls), s) : '';
	const r = get(p, c);
	return r instanceof Promise ? r.then(vObj) : vObj(r);
}
/** VBA's `GetSetting` function (the registry): always error 445, as there is no registry here. */
export const getSetting = (): never => notSupported('GetSetting');
/** VBA's `SaveSetting` statement: always error 445, as there is no registry here. */
export const saveSetting = (): never => notSupported('SaveSetting');
/** VBA's `DeleteSetting` statement: always error 445, as there is no registry here. */
export const deleteSetting = (): never => notSupported('DeleteSetting');
/** VBA's `GetAllSettings` function: always error 445, as there is no registry here. */
export const getAllSettings = (): never => notSupported('GetAllSettings');
