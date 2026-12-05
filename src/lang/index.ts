// VBA language front end ([MS-VBAL]): lexer, conditional compilation, parser, AST,
// procedure listing and highlighting. See README.md for the AST reference.
export type * from './ast/declarations';
export type * from './ast/expressions';
export type * from './ast/module';
export type * from './ast/statements';
export type { SourcePosition, Span } from './span';
export type { DateParts, NumberLiteralType, Punctuator, Token, Trivia, TypeSuffix } from './tokens';
export type { BuiltinTypeName } from './keywords';
export type { VbaDiagnostic, VbaDiagnosticCode } from './diagnostics';
export { DEFAULT_VBA_LANG_LIMITS, VbaLangLimitError, type VbaLangLimits } from './limits';
export { DEFAULT_CONDITIONAL_CONSTANTS } from './constants';
export {
	parseExpression,
	parseModule,
	tokenize,
	type ParseOptions,
	type ParseResult,
	type TokenizeResult,
} from './parse';
export {
	tokenizeForHighlight,
	type HighlightKind,
	type HighlightOptions,
	type HighlightToken,
} from './highlight';
export {
	listProcedures,
	type AutoExecInfo,
	type ListProceduresOptions,
	type MacroHost,
	type ParameterInfo,
	type ProcedureInfo,
} from './macros';
export { dateSerial } from './lexer/date-literal';
export { forEachChild } from './walk';
