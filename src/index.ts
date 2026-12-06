// The package root: the interpreter and the executor contract it implements. The language front
// end, runtime and semantic model have their own subpaths (vba-interpreter/lang, /runtime,
// /semantic, /exec, /interp).
export { Interpreter, createInterpreter } from './interp/index';
export * from './exec/index';
