/**
 * `import { ... } from 'vba-interpreter/exec'`
 *
 * The executor contract shared by the interpreter and the VBA-to-JavaScript compiler, with the
 * pieces both use: the limit guard, the mapping of a run's ending to its result, the compile gate
 * and the normalisation of host scopes.
 *
 * @module exec
 */
export * from './contract';
export { CompileGate } from './compile-gate';
export { inputKindOf, recordShapeOf } from './file-shapes';
export { normalizeDocumentObjects } from './host-scope';
export { LastingRace } from './lasting-race';
export { LimitGuard, type CancelSources } from './limit-guard';
export {
	VbaCallbackFailure,
	VbaCompileError,
	VbaStop,
	compileFailure,
	completed,
	isTrappable,
	notRun,
	outcomeOf,
	type RunFacts,
} from './outcome';
