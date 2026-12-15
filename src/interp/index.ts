/**
 * `import { ... } from 'vba-interpreter/interp'`
 *
 * The tree-walking VBA interpreter (approach 1): `createInterpreter` implements the executor
 * contract (`vba-interpreter/exec`) over the shared semantic model.
 *
 * @module interp
 */
export { createInterpreter, type InterpreterOptions } from './program';
export type { HostEvent } from './services';
export type { DebugLocal, DebugFrame, DebugPause } from './debug-snapshot';
export type {
	DebugBreakpoint,
	DebugCommand,
	DebugRunSettings,
	InterpreterDebugger,
} from './debugger';
