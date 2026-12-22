// An object's default member ([MS-VBAL] 5.6.2.2, the "simple data value"): what an operator, a
// conversion or an Is* function reads when it is handed an object. A default member may return
// another object, whose default member is read in turn, up to a fixed depth (error 443 beyond).
import { VbaAbort, VbaRuntimeError } from './errors';
import type { Awaits, MaybePromise, VbaObject } from './host';
import type { Value } from './value';

/** How many default members deep a value is read before error 443. */
export const MAX_DEFAULT_DEPTH = 16;

function asyncHost(): never {
	throw new VbaAbort(
		'internal',
		'An asynchronous default member reached a synchronous runtime path; the executor must resolve it first (resolveDefault)',
	);
}

/**
 * The simple data value of a value: an object's default member (Nothing raises 91). Synchronous:
 * a host object marked `async` is refused before it is called, and a member that answers with a
 * Promise anyway is an executor bug, reported as a `VbaAbort` (never trapped by On Error) after
 * the Promise's rejection is handled.
 */
export function scalar(v: Value): Value {
	let current = v;
	for (let depth = 0; current.vt === 9; depth++) {
		const o: VbaObject | null = current.v;
		if (o === null) throw new VbaRuntimeError(91);
		if (depth >= MAX_DEFAULT_DEPTH) throw new VbaRuntimeError(443);
		if (o.async === true) asyncHost();
		const result = o.get('', []);
		if (result instanceof Promise) {
			result.catch(() => undefined);
			asyncHost();
		}
		current = result;
	}
	return current;
}

/**
 * Resolves a value to its simple data value, awaiting asynchronous default members. Executors call
 * it on object operands before a synchronous operator when their host may be asynchronous.
 */
export async function resolveDefault(v: Value): Promise<Value> {
	let current = v;
	for (let depth = 0; current.vt === 9; depth++) {
		if (current.v === null) throw new VbaRuntimeError(91);
		if (depth >= MAX_DEFAULT_DEPTH) throw new VbaRuntimeError(443);
		current = await current.v.get('', []);
	}
	return current;
}

/**
 * The simple data value, synchronous while every default member answers synchronously: a Promise
 * appears only when a host's `get('')` returns one (compiled code and the interpreter's fast path).
 * `awaits` sees each of those before it is waited for.
 */
export function resolveDefaultMaybe(v: Value, depth = 0, awaits?: Awaits): MaybePromise<Value> {
	let current = v;
	for (; current.vt === 9; depth++) {
		if (current.v === null) throw new VbaRuntimeError(91);
		if (depth >= MAX_DEFAULT_DEPTH) throw new VbaRuntimeError(443);
		const r = current.v.get('', []);
		if (r instanceof Promise) {
			const next = depth + 1;
			return (awaits?.(r) ?? r).then((x) => resolveDefaultMaybe(x, next, awaits));
		}
		current = r;
	}
	return current;
}

/**
 * The value an information function (IsEmpty, VarType, IsNumeric, ...) inspects: an object with a
 * default member that needs no arguments reads as that member's value; an object without one (a
 * Collection, Nothing) stays an object.
 */
export function inspected(v: Value): Value {
	if (v.vt !== 9 || v.v === null) return v;
	try {
		return scalar(v);
	} catch (e) {
		if (e instanceof VbaRuntimeError && NO_DEFAULT.has(e.number)) return v;
		throw e;
	}
}

/** Errors meaning "no usable default member": not supported, no value, argument required. */
const NO_DEFAULT = new Set([438, 443, 449, 450]);
