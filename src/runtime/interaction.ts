// VBA.Interaction ([MS-VBAL] 6.1.2.8): IIf, Choose, Switch, Partition, Environ, CallByName,
// MsgBox, InputBox, DoEvents, and honest errors for what a sandboxed runtime cannot do (Shell,
// SendKeys, AppActivate, CreateObject/GetObject of external servers, the registry settings).
import { scalar, toDbl, toLng, toStr } from './coerce';
import { VbaRuntimeError, notSupported } from './errors';
import type { MaybePromise } from './host';
import { cond } from './logical';
import { DEFAULT_ENV, given, type VbaEnv, type VbaSession } from './session';
import { EMPTY_STR, NULL, vInt, vStr, type Value } from './value';

/** `IIf(expr, truePart, falsePart)`: both parts are already evaluated, as in VBA. */
export const iif = (
	expr: Value,
	truePart: Value,
	falsePart: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value => (cond(expr, env.locale) ? truePart : falsePart);

/** `Choose(index, ...choices)`: Null when `index` is out of range; it is truncated toward zero. */
export function choose(index: Value, choices: readonly Value[], env: VbaEnv = DEFAULT_ENV): Value {
	const i = scalar(index);
	if (i.vt === 1) throw new VbaRuntimeError(94);
	const n = Math.trunc(toDbl(i, env.locale));
	return choices[n - 1] ?? NULL;
}

/** `Switch(expr1, value1, ...)`: the value of the first true expression, else Null. */
export function switchOf(pairs: readonly Value[], env: VbaEnv = DEFAULT_ENV): Value {
	if (pairs.length % 2 !== 0) throw new VbaRuntimeError(5);
	for (let i = 0; i < pairs.length; i += 2) {
		if (cond(pairs[i] as Value, env.locale)) return pairs[i + 1] as Value;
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
	if ([number, start, stop, interval].some((v) => scalar(v).vt === 1)) return NULL;
	const n = toLng(scalar(number), env.locale);
	const lo = toLng(scalar(start), env.locale);
	const hi = toLng(scalar(stop), env.locale);
	const step = toLng(scalar(interval), env.locale);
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
		const value = s.environ(v.v);
		return value ? vStr(value) : EMPTY_STR;
	}
	const n = toLng(v, s.locale);
	if (n < 1 || n > 255) throw new VbaRuntimeError(5);
	return EMPTY_STR;
}

/** `vbMethod`, `vbGet`, `vbLet`, `vbSet` (VbCallType). */
export const VB_METHOD = 1;
export const VB_GET = 2;
export const VB_LET = 4;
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
	const name = toStr(scalar(procName), env.locale);
	switch (toLng(scalar(callType), env.locale)) {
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

const after = (r: MaybePromise<void>): MaybePromise<Value> =>
	r instanceof Promise ? r.then(() => EMPTY_STR) : EMPTY_STR;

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
	const text = toStr(scalar(prompt), s.locale);
	const style = given(buttons) ? toLng(scalar(buttons), s.locale) : 0;
	const caption = given(title) ? toStr(scalar(title), s.locale) : '';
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
	const text = toStr(scalar(prompt), s.locale);
	const caption = given(title) ? toStr(scalar(title), s.locale) : '';
	const initial = given(defaultText) ? toStr(scalar(defaultText), s.locale) : '';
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

export const shell = (): never => notSupported('Shell');
export const sendKeys = (): never => notSupported('SendKeys');
export const appActivate = (): never => notSupported('AppActivate');
/** External automation servers do not exist here; hosts expose their own objects instead. */
export const createObject = (cls: Value, env: VbaEnv = DEFAULT_ENV): never => {
	throw new VbaRuntimeError(
		429,
		`ActiveX component can't create object (${toStr(scalar(cls), env.locale)})`,
	);
};
export const getObject = (): never => {
	throw new VbaRuntimeError(429);
};
export const getSetting = (): never => notSupported('GetSetting');
export const saveSetting = (): never => notSupported('SaveSetting');
export const deleteSetting = (): never => notSupported('DeleteSetting');
export const getAllSettings = (): never => notSupported('GetAllSettings');
