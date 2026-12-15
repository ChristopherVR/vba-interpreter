// Unqualified text functions in a plain Basic module. Reuse the guarded
// search, replacement and collation paths after resolving Basic's flags.
import { toBool } from './coerce';
import { compareCode, TEXT_COMPARE, BINARY_COMPARE, type CompareMode } from './compare-mode';
import { DEFAULT_ENV, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { inStr, replace, strComp } from './strings-search';
import { given, vInt, type Value } from './value';

/** Basic InStr defaults to a case-insensitive search. Supplying Compare
 * also requires a Start argument, even when arguments are named. */
export function basicInStr(
	start: Value | undefined,
	string1: Value,
	string2: Value,
	compare?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	if (!given(string1) || !given(string2)) throw new VbaRuntimeError(449);
	if (given(compare) && !given(start)) throw new VbaRuntimeError(5);
	const result = inStr(start, string1, string2, compare, TEXT_COMPARE, env);
	// The documented Integer result cannot represent all valid offsets.
	return result.vt === 3 && result.v >= -32768 && result.v <= 32767 ? vInt(result.v) : result;
}

/** Basic Replace takes a Boolean Compare, defaulting to True. */
export function basicReplace(
	expression: Value,
	find: Value,
	replacement: Value,
	start?: Value,
	count?: Value,
	compare?: Value,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	if (!given(expression) || !given(find) || !given(replacement)) throw new VbaRuntimeError(449);
	const mode = !given(compare) || toBool(compare, env) ? TEXT_COMPARE : BINARY_COMPARE;
	return replace(expression, find, replacement, start, count, undefined, mode, env);
}

/** The explicit Basic StrComp flags are the reverse of VBA's. For an
 * omitted flag retain the interpreter's module comparison setting. */
export function basicStrComp(
	string1: Value,
	string2: Value,
	compare?: Value,
	optionCompare: CompareMode = 0,
	env: VbaEnv = DEFAULT_ENV,
): Value {
	if (!given(string1) || !given(string2)) throw new VbaRuntimeError(449);
	const flag = compareCode(compare, env);
	if (flag !== undefined && flag !== 0 && flag !== 1) throw new VbaRuntimeError(5);
	const mode = flag === undefined ? optionCompare : flag === 0 ? TEXT_COMPARE : BINARY_COMPARE;
	return strComp(string1, string2, undefined, mode, env);
}
