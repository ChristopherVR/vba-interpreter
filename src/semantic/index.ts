/**
 * `import { ... } from 'vba-interpreter/semantic'`
 *
 * The semantic layer ([MS-VBAL] 5): binds a parsed project into one model both executors use.
 * `bindProgram` resolves every name, call, index and `With` member, types every expression,
 * matches call arguments to parameters and reports compile errors in VBA's wording. It depends
 * only on `lang` and pure numeric helpers; the runtime and the executors build on it.
 *
 * @module semantic
 */
export { bindProgram, type BindOptions, type SourceModuleInput } from './bind/program';
export { bindWatch, MAX_WATCH_LENGTH, type BoundWatch, type WatchError } from './bind/watch';
export {
	currencyExpression,
	currencyConversion,
	doubleExpression,
	type DoublePlan,
} from './double-expression';
export { DoubleConstants } from './double-constants';
export { BoundProgram, BindingTable } from './program';
export {
	comparisonTyping,
	isStaticallyTyped,
	isTypedOperand,
	typedLengthVt,
	type BoundLookup,
} from './operands';
export { wholeNumberType, type WholeNumberLookup } from './whole-number';
export { basicAssignment } from './bindings';
export { BoundModule, type ModuleMemberSymbol, type ModuleOptions } from './module';
export { BoundProcedure, ProcedureFacts, PropertyGroup } from './procedure';
export type {
	ArgumentPassing,
	Binding,
	BoundArgument,
	CallSite,
	Invocation,
	WithBlock,
} from './bindings';
export {
	SEMANTIC_ERROR_NUMBERS,
	SEMANTIC_MESSAGES,
	type BoundDiagnostic,
	type SemanticDiagnosticCode,
} from './diagnostics';
export {
	UsageFacts,
	type ConstSymbol,
	type DeclareParam,
	type DeclareSymbol,
	type EnumMemberSymbol,
	type EnumSymbol,
	type EventSymbol,
	type ParamSymbol,
	type UdtFieldSymbol,
	type UdtSymbol,
	type VariableScope,
	type VariableSymbol,
} from './symbols';
export {
	OBJECT,
	VARIANT,
	isVariant,
	scalarType,
	storageVt,
	vtOfScalar,
	type ArrayType,
	type ObjectType,
	type ScalarType,
	type ScalarTypeName,
	type StaticType,
	type UdtType,
	type VariantType,
} from './types';
export * from './library/index';
export { forEachStatement, nestedBodies } from './bind/locals';
