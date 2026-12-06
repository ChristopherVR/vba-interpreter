// The VBA runtime: values, conversions, operators, errors and the standard library that both VBA
// executors call (the tree-walking interpreter and the VBA-to-JavaScript compiler's generated
// code). Everything is a plain function over plain value objects, with no hidden state: the
// state a program shares (Err, Rnd, the clock, the host UI) lives in a `VbaSession` the executor
// creates and passes in. Nothing here evaluates code.
//
// Calling convention:
// - Values are `Value` objects (`value.ts`); build literals with `vInt`, `vStr`, ... and use the
//   EMPTY, NULL, NOTHING, TRUE, FALSE and MISSING constants.
// - Library functions take and return `Value`s. An omitted optional argument is `undefined` or
//   `MISSING`. A function that reads regional settings or limits takes `env: VbaEnv` last; one that
//   reads or changes session state takes the `VbaSession` first. `$` forms end in `S`
//   (`left`/`leftS`), returning String and raising error 94 for Null.
// - Operators take a `strict` flag (no operand declared Variant: overflow raises error 6) or a
//   comparison `mode` (CMP_TEXT for Option Compare Text, CMP_TYPED when an operand is not a
//   Variant).
// - Host objects implement `VbaObject` (`host.ts`); any member may return a Promise, which
//   executors await. Synchronous library paths that meet one raise error 51.
// - Errors are thrown as `VbaRuntimeError` (trappable by On Error) or `VbaAbort` (never trapped).
export * from './value';
export * from './errors';
export * from './err-object';
export * from './locale';
export * from './limits';
export * from './session';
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
export { floatToStr, parseNum, parsedToNumber, type ParsedNum } from './numtext';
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
export * from './compare';
export * from './logical';
export * from './like';
export * from './array';
export * from './udt';
export * from './ref';
export * from './copy';
export * from './host';
export * from './host-class';
export * from './collection';
export * from './information';
export * from './strings';
export * from './strings-search';
export * from './strings-conv';
export * from './conversion';
export * from './interaction';
export * from './debug';
export * from './filesystem';
export * from './test-host';
