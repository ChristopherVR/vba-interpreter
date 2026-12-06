// The shape of VBA's standard library as the binder and both executors see it: each entry names
// the runtime export that implements it and how to call that export, so the interpreter's dispatch
// table and the compiler's generated calls are built from one list.
import { scalarType, VARIANT, type ScalarTypeName, type StaticType } from '../types';

/**
 * How to call the runtime export with the bound arguments (an omitted optional argument is
 * `undefined`; arguments are padded to `params.length`):
 * - `env`: `fn(...args, env)`;
 * - `compare`: `fn(...args, optionCompareText, env)` (the module's Option Compare decides the default);
 * - `session`: `fn(session, ...args)`;
 * - `pure`: `fn(...args)`;
 * - `list`: `fn(...fixed, rest, env)`: the ParamArray tail as one array (Choose, Switch, CallByName);
 * - `special`: the executor implements it (Array, LBound, UBound, IsMissing on frames, Erl, ...).
 */
/**
 * How a runtime export is called: `env` (args, env), `conversion` (the one argument, env, typed:
 * whether it is a literal or of a declared non-Variant type, see the invocation's `typedArgument`),
 * `compare` (args, Option Compare mode, env), `session` (session, args), `pure` (args), `list`
 * (args, ParamArray values, env), `special` (the executor implements it).
 */
export type LibraryConvention =
	| 'env'
	| 'conversion'
	| 'compare'
	| 'session'
	| 'pure'
	| 'list'
	| 'special';

export interface LibraryFunction {
	readonly kind: 'function';
	/** The canonical VBA name, with `$` for the String forms. */
	readonly name: string;
	/** The runtime export (`leftS`), or null for `special` entries. */
	readonly runtime: string | null;
	readonly convention: LibraryConvention;
	/** Parameter names in order, for named arguments (`InStr(Start:=2, ...)`). */
	readonly params: readonly string[];
	/** How many leading parameters are required. */
	readonly required: number;
	/** The last parameter is a ParamArray. */
	readonly paramArray: boolean;
	/**
	 * `InStr`/`InStrB`: the first parameter is optional although it comes first, so a call with
	 * `required` arguments leaves it out (`InStr(s, "x")` is `InStr(, s, "x")`).
	 */
	readonly leadingOptional: boolean;
	readonly returns: StaticType;
	/** May answer with a Promise (MsgBox, InputBox, DoEvents, CallByName on a host object). */
	readonly async: boolean;
	/** A statement-like procedure called without a result (Randomize). */
	readonly statement: boolean;
	/**
	 * May return an object (CallByName, Choose, CreateObject, GetObject, IIf, Switch): using the
	 * result as a value may read its default member.
	 */
	readonly mayReturnObject: boolean;
}

export interface LibraryConstant {
	readonly kind: 'constant';
	readonly name: string;
	readonly value: number | string;
	/** `Long` for the numeric enum constants, `String` for vbCrLf and the like. */
	readonly type: StaticType;
}

/** The objects VBA's library provides: `Err`, `Debug`, and the `VBA` qualifier itself. */
export interface LibraryObject {
	readonly kind: 'object';
	readonly name: 'Err' | 'Debug' | 'VBA';
}

export type LibraryEntry = LibraryFunction | LibraryConstant | LibraryObject;

export interface FunctionOptions {
	readonly required?: number;
	readonly returns?: ScalarTypeName | 'Variant';
	readonly async?: boolean;
	readonly statement?: boolean;
	readonly leadingOptional?: boolean;
	readonly mayReturnObject?: boolean;
}

/**
 * A function entry: `params` is a space-separated list; a trailing `...` marks the last one as a
 * ParamArray. `required` defaults to every parameter but a ParamArray.
 */
export function fn(
	name: string,
	runtime: string | null,
	convention: LibraryConvention,
	params: string,
	options: FunctionOptions = {},
): LibraryFunction {
	const list = params === '' ? [] : params.split(' ');
	const paramArray = list.at(-1)?.endsWith('...') ?? false;
	const names = list.map((p) => p.replace('...', ''));
	const returns =
		options.returns === undefined || options.returns === 'Variant'
			? name.endsWith('$')
				? scalarType('String')
				: VARIANT
			: scalarType(options.returns);
	return Object.freeze({
		kind: 'function',
		name,
		runtime,
		convention,
		params: names,
		required: options.required ?? (paramArray ? names.length - 1 : names.length),
		paramArray,
		leadingOptional: options.leadingOptional ?? false,
		returns,
		async: options.async ?? false,
		mayReturnObject: options.mayReturnObject ?? false,
		statement: options.statement ?? false,
	});
}

/** A function with a `$` twin that calls a separate runtime export (`Left`/`Left$`). */
export function twin(
	name: string,
	runtime: string,
	runtimeS: string,
	convention: LibraryConvention,
	params: string,
	options: FunctionOptions = {},
): LibraryFunction[] {
	return [
		fn(name, runtime, convention, params, options),
		fn(`${name}$`, runtimeS, convention, params, { ...options, returns: 'String' }),
	];
}
