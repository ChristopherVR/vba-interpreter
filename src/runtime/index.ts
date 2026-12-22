/**
 * `import { ... } from 'vba-interpreter/runtime'`
 *
 * The VBA runtime: values, conversions, operators, errors and the standard library that both VBA
 * executors call (the tree-walking interpreter and the VBA-to-JavaScript compiler's generated
 * code). Everything is a plain function over plain value objects, with no hidden state: what a
 * program shares (regional settings, limits, the clock and time zone, the Like cache, Err, Rnd,
 * the host UI) lives in a `VbaEnv` / `VbaSession` the executor creates and passes in. Nothing here
 * evaluates code.
 *
 * Calling convention:
 * - Values are `Value` objects (`value.ts`); build literals with `vInt`, `vStr`, ... and use the
 *   EMPTY, NULL, NOTHING, TRUE, FALSE and MISSING constants.
 * - Every value operation that reads regional settings, limits or the clock (coercions, operators,
 *   library functions, containers) takes `env: VbaEnv` as its LAST, optional parameter. A session is
 *   an environment. A function that reads or changes session state (Rnd, MsgBox, Environ) takes
 *   the `VbaSession` FIRST. `$` forms end in `S` (`left`/`leftS`), returning String and raising
 *   error 94 for Null.
 * - Arithmetic and logical operators take `strict` (no operand declared Variant) before `env`.
 *   Relational operators take `compare` (BINARY_COMPARE or TEXT_COMPARE, the module's Option
 *   Compare) and `typed` (a ComparisonTyping); `like` takes `compare`. Library functions
 *   with a Compare argument take the module's Option Compare as a `CompareMode` right after it.
 * - Stores copy arrays and UDTs (Cell, refOf, VbaArray.set, Udt.set, Collection.Add); executors
 *   never call `copyValue` themselves (`copy.ts`).
 * - Host objects implement `VbaObject` (`host.ts`); any member may return a Promise, which
 *   executors await (`resolveDefault` for default members). Synchronous runtime paths never call a
 *   host marked `async` and abort with VbaAbort('internal') if a Promise reaches them.
 * - Errors are thrown as `VbaRuntimeError` (trappable by On Error) or `VbaAbort` (never trapped).
 *
 * @module runtime
 */
export * from './value';
export * from './errors';
export * from './err-object';
export * from './locale';
export * from './limits';
export * from './env';
export * from './session';
export * from './like-cache';
export * from './scalar';
export * from './settled-arguments';
export * from './text-case';
export { collationKey, compareKeys, textKey, type CollationKey } from './text-collate';
export { SearchText } from './text-search';
export { vbaNumberOf, automationMessage } from './hresult';
export { ansiChar, ansiCode, ansiRoundTrip } from './ansi';
export {
	CUR_MAX,
	CUR_MIN,
	curFromNumber,
	curToNumber,
	curToString,
	decFromNumber,
	decFromString,
	decToNumber,
	decToString,
	roundEven,
	type Dec,
} from './fixed';
export { floatToStr } from './numtext';
export { parseNum, parsedToNumber, parsesAsDouble, type ParsedNum } from './numparse';
export * from './date-serial';
export * from './date-text';
export * from './week';
export * from './datetime';
export * from './datetime-calc';
export * from './format';
export * from './math';
export * from './rnd';
export * from './financial';
export * from './financial-iter';
export * from './coerce';
export * from './arith';
export * from './double-expression';
export * from './compare';
export * from './logical';
export * from './like';
export * from './array';
export * from './array-build';
export * from './default-value';
export * from './udt';
export * from './udt-lset';
export * from './ref';
export * from './copy';
export * from './host';
export * from './host-class';
export * from './collection';
export * from './lifetime';
export * from './counting-store';
export * from './holder';
export * from './for-each';
export * from './let-member';
export * from './type-is';
export * from './information';
export * from './strings';
export * from './strings-search';
export * from './basic-text';
export * from './basic-date';
export * from './strings-conv';
export * from './conversion';
export * from './interaction';
export * from './settings';
export * from './addresses';
export * from './clock-set';
export * from './platform';
export {
	BUILTIN_OBJECTS,
	earlyBoundProgId,
	createDictionary,
	createFileSystemObject,
	createRegExp,
	dictionaryObject,
	regExpObject,
} from './objects/index';
export * from './debug';
export * from './filesystem';
export * from './test-host';
