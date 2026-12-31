// The shape of VBA's standard library as the binder and both executors see it: each entry names
// the runtime export that implements it and how to call that export, so the interpreter's dispatch
// table and the compiler's generated calls are built from one list.
import { scalarType, VARIANT, type ScalarTypeName, type StaticType } from '../types';
import type { LibraryEnumName } from './enums';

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

/** A function or statement of VBA's library (`Left`, `MsgBox`, `Randomize`). */
export interface LibraryFunction {
	/** Marks a function entry. */
	readonly kind: 'function';
	/** The canonical VBA name, with `$` for the String forms. */
	readonly name: string;
	/** The runtime export (`leftS`), or null for `special` entries. */
	readonly runtime: string | null;
	/** How an executor calls the runtime export. */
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
	/** The static type of the result: `String` for the `$` forms, Variant unless stated. */
	readonly returns: StaticType;
	/** May answer with a Promise (MsgBox, InputBox, DoEvents, CallByName on a host object). */
	readonly async: boolean;
	/** A statement-like procedure called without a result (Randomize). */
	readonly statement: boolean;
	/**
	 * May return an object (CallByName, Choose, CreateObject, CVar, GetObject, IIf, Switch): using the
	 * result as a value may read its default member.
	 */
	readonly mayReturnObject: boolean;
	/** The runtime export `(session, value)` a Let to the name calls (`Date = d`); null for none. */
	readonly setter: string | null;
}

/** A built-in constant (`vbCrLf`, `vbTextCompare`). */
export interface LibraryConstant {
	/** Marks a constant entry. */
	readonly kind: 'constant';
	/** The constant's name, in its canonical spelling. */
	readonly name: string;
	/** Its value. */
	readonly value: number | string;
	/** `Long` for the numeric enum constants (`Integer` for key codes), `String` for vbCrLf and the like. */
	readonly type: StaticType;
}

/** Names of supported standard library module qualifiers. */
export type LibraryModuleName =
	| 'Constants'
	| 'Strings'
	| 'DateTime'
	| 'Conversion'
	| 'Math'
	| 'Financial'
	| 'Information'
	| 'Interaction'
	| 'FileSystem';

/** Runtime objects (`Err`, `Debug`) and compile-time qualifiers: modules and enumerations. */
export interface LibraryObject {
	/** Marks an object entry. */
	readonly kind: 'object';
	/** Which object. */
	readonly name: 'Err' | 'Debug' | 'VBA' | LibraryModuleName | LibraryEnumName | 'Scripting';
	/** An enumeration of the Scripting library (`Scripting.IOMode`), by its lower-case name. */
	readonly scriptingEnum?: string;
}

/** Any entry of VBA's library, told apart by `kind`. */
export type LibraryEntry = LibraryFunction | LibraryConstant | LibraryObject;

/** The optional settings of a function entry built with `fn` or `twin`. */
export interface FunctionOptions {
	/** See {@link LibraryFunction.required}. Defaults to every parameter but a ParamArray. */
	readonly required?: number;
	/** The result type. Defaults to `String` for a name ending in `$`, else Variant. */
	readonly returns?: ScalarTypeName | 'Variant';
	/** See {@link LibraryFunction.async}. Defaults to false. */
	readonly async?: boolean;
	/** See {@link LibraryFunction.statement}. Defaults to false. */
	readonly statement?: boolean;
	/** See {@link LibraryFunction.leadingOptional}. Defaults to false. */
	readonly leadingOptional?: boolean;
	readonly mayReturnObject?: boolean;
	/** See {@link LibraryFunction.setter}. */
	readonly setter?: string;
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
		setter: options.setter ?? null,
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
