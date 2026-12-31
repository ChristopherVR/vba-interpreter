// VBA.Interaction ([MS-VBAL] 6.1.2.8): IIf, Choose, Switch, Partition, Environ, CallByName,
// MsgBox, InputBox, DoEvents, and what only the platform can do (Shell, SendKeys,
// AppActivate, CreateObject/GetObject of external servers): an honest error without it.
import { scalar, toBool, toLLng, toLng, toSng, toStr } from './coerce';
import { VbaRuntimeError, notSupported } from './errors';
import { pow10, roundEven } from './fixed';
import type { MaybePromise } from './host';
import { cond } from './logical';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { checkStringLength } from './limits';
import type { DialogHelp, InputBoxOptions, VbaSession } from './session';
import {
	EMPTY,
	EMPTY_STR,
	NULL,
	NULL_STR,
	VT,
	vDbl,
	vInt,
	vObj,
	vStr,
	type Value,
	given,
} from './value';
import { BUILTIN_OBJECTS } from './objects/index';
import { yieldToHost } from './yield-to-host';

/** `IIf(expr, truePart, falsePart)`: both parts are already evaluated, as in VBA. */
export const iif = (
	expr: Value,
	truePart: Value,
	falsePart: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value => (cond(expr, env) ? truePart : falsePart);

/** `Choose(index, ...choices)`: coerce `index` to Single, then truncate toward zero. */
export function choose(index: Value, choices: readonly Value[], env: VbaEnv = DEFAULT_ENV): Value {
	const i = scalar(index);
	if (i.vt === 1) throw new VbaRuntimeError(94);
	const n = Math.trunc(toSng(i, env));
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

/** Excel's floating Partition path rejects values outside [-2^62, 2^62). */
function partitionFloat(n: number): bigint {
	const bound = 2 ** 62;
	if (!Number.isFinite(n) || n < -bound || n >= bound) throw new VbaRuntimeError(6);
	return BigInt(roundEven(n));
}

function partitionInteger(value: Value, env: VbaEnv): bigint {
	if (value.vt === VT.Single || value.vt === VT.Double) return partitionFloat(value.v);
	if (value.vt === VT.Decimal) {
		// An integral Decimal stays exact. Excel rounds a fractional one through binary floating
		// point, scaling its mantissa first rather than parsing a printed decimal.
		const scale = pow10(value.s);
		if (value.v % scale !== 0n) return partitionFloat(Number(value.v) / Number(scale));
	}
	return toLLng(value, env);
}

/** `Partition(number, start, stop, interval)`: labels over signed 64-bit integer ranges. */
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
		if (value.vt === VT.Null) return NULL;
		args[index] = value;
	}
	const [value, lower, upper, size] = args;
	const n = partitionInteger(value, env);
	const lo = partitionInteger(lower, env);
	const hi = partitionInteger(upper, env);
	const step = partitionInteger(size, env);
	if (lo < 0n || hi <= lo || step < 1n) throw new VbaRuntimeError(5);
	const below = lo - 1n;
	// Excel's internal signed arithmetic wraps when constructing a display boundary.
	const above = BigInt.asIntN(64, hi + 1n);
	const width = Math.max(String(above).length, String(below).length);
	let left = '';
	let right = '';
	if (n < lo) {
		right = String(below);
	} else if (n > hi) {
		left = String(above);
	} else {
		const first = lo + ((n - lo) / step) * step;
		const end = BigInt.asIntN(64, first + step - 1n);
		left = String(first);
		right = String(end < hi ? end : hi);
	}
	checkStringLength(Math.max(width, left.length) + 1 + Math.max(width, right.length), env.limits);
	return vStr(`${left.padStart(width)}:${right.padStart(width)}`);
}

/**
 * `Environ(name)` or `Environ(n)` (the nth `NAME=value`): the host decides what is visible; by default nothing is, so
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
	const entry: unknown = s.environList()[n - 1];
	if (typeof entry !== 'string' || entry === '') return EMPTY_STR;
	checkStringLength(entry.length, s.limits);
	return vStr(entry);
}

/** `vbMethod` (VbCallType): {@link callByName} calls a method. */
export const VB_METHOD = 1;
/** `vbGet` (VbCallType): {@link callByName} reads a property. */
export const VB_GET = 2;
/** `vbLet` (VbCallType): {@link callByName} assigns a property; the last argument is the value. */
export const VB_LET = 4;
/** `vbSet` (VbCallType): {@link callByName} sets an object property; the last argument is it. */
export const VB_SET = 8;

/**
 * What `CallByName` answers when the procedure it calls raises an error: the number, or 440
 * ("Automation error") for an HRESULT such as `vbObjectError + 513`, with the number's own text
 * and none of the source, description and help the error was raised with (conformance case
 * late_callbyname_errors).
 */
export function errorByName(e: unknown): unknown {
	return e instanceof VbaRuntimeError ? new VbaRuntimeError(e.number < 0 ? 440 : e.number) : e;
}

/** Runs what `CallByName` calls, with its errors as {@link errorByName} gives them. */
export function withErrorsByName<T>(run: () => MaybePromise<T>): MaybePromise<T> {
	const fail = (e: unknown): never => {
		throw errorByName(e);
	};
	try {
		const r = run();
		return r instanceof Promise ? r.catch(fail) : r;
	} catch (e) {
		return fail(e);
	}
}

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
		// Either kind of access (3): how a late-bound expression reads a member.
		case VB_METHOD | VB_GET:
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

/** The `HelpFile` and `Context` arguments: error 5 for one without the other. */
function helpOf(s: VbaSession, file?: Value, context?: Value): DialogHelp | undefined {
	if (given(file) !== given(context)) throw new VbaRuntimeError(5);
	if (!given(file) || !given(context)) return undefined;
	return { file: toStr(scalar(file), s), context: toLng(scalar(context), s) };
}

/**
 * `MsgBox(prompt[, buttons[, title]])`: the `VbMsgBoxResult`. Without a host UI there is nobody to
 * answer, so it raises error 445 rather than pretending a button was pressed.
 */
export function msgBox(
	s: VbaSession,
	prompt: Value,
	buttons?: Value,
	title?: Value,
	helpFile?: Value,
	context?: Value,
): MaybePromise<Value> {
	if (!s.ui) notSupported('MsgBox');
	const help = helpOf(s, helpFile, context);
	const text = toStr(scalar(prompt), s);
	const style = given(buttons) ? toLng(scalar(buttons), s) : 0;
	const caption = given(title) ? toStr(scalar(title), s) : '';
	const r = help ? s.ui.msgBox(text, style, caption, help) : s.ui.msgBox(text, style, caption);
	return r instanceof Promise ? r.then((n) => vInt(n)) : vInt(r);
}

/** `InputBox(prompt[, title[, default[, xpos[, ypos[, helpfile, context]]]]])`: "" when cancelled. */
export function inputBox(
	s: VbaSession,
	prompt: Value,
	title?: Value,
	defaultText?: Value,
	xPos?: Value,
	yPos?: Value,
	helpFile?: Value,
	context?: Value,
): MaybePromise<Value> {
	if (!s.ui) notSupported('InputBox');
	const help = helpOf(s, helpFile, context);
	const options: InputBoxOptions = {
		...(given(xPos) ? { x: toSng(scalar(xPos), s) } : {}),
		...(given(yPos) ? { y: toSng(scalar(yPos), s) } : {}),
		...(help ? { help } : {}),
	};
	const text = toStr(scalar(prompt), s);
	const caption = given(title) ? toStr(scalar(title), s) : '';
	const initial = given(defaultText) ? toStr(scalar(defaultText), s) : '';
	// A cancelled dialog gives the null string, which is how a program tells it from "" (StrPtr).
	const wrap = (answer: string | null): Value =>
		answer === null ? NULL_STR : answer === '' ? EMPTY_STR : vStr(answer);
	const r =
		Object.keys(options).length > 0
			? s.ui.inputBox(text, caption, initial, options)
			: s.ui.inputBox(text, caption, initial);
	return r instanceof Promise ? r.then(wrap) : wrap(r);
}

/** `DoEvents`: yields to the host's event loop; resolves to 0 (no open forms). */
export function doEvents(): Promise<Value> {
	return yieldToHost().then(() => vInt(0));
}

/** `Command()`: the command line the host gave, "" by default. */
export const command = (s: VbaSession): Value =>
	s.commandLine === '' ? EMPTY_STR : vStr(s.commandLine);

/** `Beep`: the host's sound, when it has one. */
export const beep = (s: VbaSession): void => s.ui?.beep?.();

/** `IMEStatus`: 0 (`vbIMENoOp`), as on a system without an input method editor. */
export const imeStatus = (): Value => vInt(0);

const flagOf = (v: Value | undefined, s: VbaSession): boolean =>
	v !== undefined && given(v) && toBool(v, s);

/**
 * `Shell(pathname, [windowstyle])`: the platform starts the program and answers its task ID, a
 * Double. Without one, error 445: nothing here can run a program.
 */
export function shell(s: VbaSession, path: Value, style?: Value): MaybePromise<Value> {
	const run = s.platform.shell ?? notSupported('Shell');
	const window = style !== undefined && given(style) ? toLng(style, s) : 2;
	const id = run(toStr(path, s), window);
	return id instanceof Promise ? id.then(vDbl) : vDbl(id);
}

const finished = (r: MaybePromise<void>): MaybePromise<Value> =>
	r instanceof Promise ? r.then(() => EMPTY) : EMPTY;

/** `SendKeys string, [wait]`, through the platform (error 445 without one). */
export function sendKeys(s: VbaSession, keys: Value, wait?: Value): MaybePromise<Value> {
	const send = s.platform.sendKeys ?? notSupported('SendKeys');
	return finished(send(toStr(keys, s), flagOf(wait, s)));
}

/** `AppActivate title, [wait]`, through the platform (error 445 without one). */
export function appActivate(s: VbaSession, title: Value, wait?: Value): MaybePromise<Value> {
	const activate = s.platform.appActivate ?? notSupported('AppActivate');
	return finished(activate(toStr(title, s), flagOf(wait, s)));
}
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

/**
 * `GetObject(path, class)`: the platform's `getObject`. Without one, a zero-length path asks for a
 * new object of the class, as CreateObject does; an omitted path asks for a running one and any
 * other path for a file's, neither of which there is without COM (error 429).
 */
export function getObject(s: VbaSession, path?: Value, cls?: Value): MaybePromise<Value> {
	const get = s.platform.getObject;
	if (!get) {
		const fresh = path !== undefined && given(path) && toStr(scalar(path), s) === '';
		if (fresh && cls !== undefined && given(cls)) return createObject(s, cls);
		throw new VbaRuntimeError(429);
	}
	const p = path !== undefined && given(path) ? toStr(scalar(path), s) : '';
	const c = cls !== undefined && given(cls) ? toStr(scalar(cls), s) : '';
	const r = get(p, c);
	return r instanceof Promise ? r.then(vObj) : vObj(r);
}
