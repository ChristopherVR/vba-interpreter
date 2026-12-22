/**
 * `import { createInterpreter } from 'vba-interpreter'`
 *
 * The package root: the interpreter and the executor contract it implements. The language front
 * end, runtime and semantic model have their own subpaths (vba-interpreter/lang, /runtime,
 * /semantic, /exec, /interp).
 *
 * @module vba-interpreter
 */
export {
	createInterpreter,
	type InterpreterOptions,
	type InterpreterDebugger,
	type DebugRunSettings,
	type DebugLocal,
	type DebugFrame,
	type DebugInspector,
	type DebugMember,
	type DebugPause,
	type DebugResult,
	type DebugValue,
	type DebugBreakpoint,
	type DebugCommand,
} from './interp/index';
export * from './exec/index';
