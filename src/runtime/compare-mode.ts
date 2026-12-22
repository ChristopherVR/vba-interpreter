// The one representation of a string compare mode everywhere in the runtime: the relational
// operators, Like, and the Compare argument of InStr, InStrRev, Replace, Split, Filter and StrComp.
// The numbers are VBA's own vbBinaryCompare and vbTextCompare.
import { toLng } from './coerce-num';
import type { VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { MISSING_CODE, type Value } from './value';

/** 0 binary (code units), 1 text (Option Compare Text rules). */
export type CompareMode = 0 | 1;

/** `vbBinaryCompare` (0): strings compare by UTF-16 code units (`Option Compare Binary`). */
export const BINARY_COMPARE: CompareMode = 0;
/** `vbTextCompare` (1): strings compare without case, by the locale (`Option Compare Text`). */
export const TEXT_COMPARE: CompareMode = 1;

/**
 * Resolves a library function's Compare argument. Omitted Compare uses the module mode.
 * Some functions also accept explicit vbUseCompareOption (-1). A locale identifier (LCID) asks
 * for that locale's text comparison, which here follows the text rules every locale shares.
 */
export function compareArg(
	compare: Value | undefined,
	moduleCompare: CompareMode,
	env: VbaEnv,
	{ allowExplicitModuleMode = true }: { allowExplicitModuleMode?: boolean } = {},
): CompareMode {
	return resolveCompareCode(compareCode(compare, env), moduleCompare, allowExplicitModuleMode);
}

/** Coerce Compare to a Long before the caller applies its validation rules. */
export function compareCode(compare: Value | undefined, env: VbaEnv): number | undefined {
	if (compare === undefined || (compare.vt === 10 && compare.v === MISSING_CODE)) return undefined;
	return toLng(compare, env);
}

/**
 * Whether a number has the form of a Windows locale identifier ([MS-LCID] 2.1): a primary language
 * in its low ten bits, a sublanguage in the next six and an optional sort order above them. The
 * user default (1024) and system default (2048) locales count.
 */
function isLcid(c: number): boolean {
	const language = c & 0x3ff;
	const sublanguage = (c >> 10) & 0x3f;
	if (c < 0x400 || c > 0xf_ffff || sublanguage === 0) return false;
	return language === 0 ? c === 0x400 || c === 0x800 : language <= 0x92 && sublanguage <= 0x15;
}

/** Validate a coerced Compare value, which may need to wait until after other operands. */
export function resolveCompareCode(
	c: number | undefined,
	moduleCompare: CompareMode,
	allowExplicitModuleMode: boolean,
): CompareMode {
	if (c === undefined || (c === -1 && allowExplicitModuleMode)) return moduleCompare;
	if (c === 0 || c === 1) return c;
	if (isLcid(c)) return TEXT_COMPARE;
	throw new VbaRuntimeError(5);
}
