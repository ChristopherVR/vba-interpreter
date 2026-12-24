// Compile errors the binder finds ([MS-VBAL] 5: name resolution and declaration rules), in the
// VBA editor's wording. Parse diagnostics from `lang` are carried through with their module.
import type { Span, VbaDiagnostic } from '../lang/index';
import { USAGE_MESSAGES, type UsageDiagnosticCode } from './usage-messages';

/** The compile errors the binder reports. `SEMANTIC_MESSAGES` gives each one's wording. */
export type SemanticDiagnosticCode =
	| 'variable-not-defined'
	| 'sub-or-function-not-defined'
	| 'duplicate-declaration'
	| 'ambiguous-name'
	| 'label-not-defined'
	| 'byref-argument-type-mismatch'
	| 'wrong-number-of-arguments'
	| 'argument-not-optional'
	| 'named-argument-not-found'
	| 'invalid-use-of-me'
	| 'user-defined-type-not-defined'
	| 'method-or-data-member-not-found'
	| 'type-mismatch'
	| 'expected-array'
	| 'invalid-qualifier'
	| 'constant-expression-required'
	| 'declare-not-supported'
	| 'exit-not-allowed'
	| 'exit-not-in-loop'
	| 'only-valid-in-object-module'
	| 'constant-assignment'
	| 'invalid-me'
	| 'for-each-variable'
	| 'for-each-array-variable'
	| 'record-in-variant'
	| 'object-required'
	| 'assign-to-array'
	| 'expected-function'
	| 'interface-member-missing'
	| 'object-module-public'
	| 'object-module-type'
	| 'object-module-record'
	| 'duplicate-option'
	| 'duplicate-deftype'
	| 'deftype-after-declaration'
	| 'array-already-dimensioned'
	| 'declaration-after-procedure'
	| 'option-private-in-object-module'
	| 'named-argument-already-specified'
	| 'named-arguments-not-allowed'
	| 'param-array-named-arguments'
	| 'event-not-found'
	| 'syntax-error'
	| 'expected-optional'
	| 'expected-type-name'
	| 'overflow'
	| 'invalid-use-of-new'
	| 'invalid-constant-type'
	| 'circular-dependency'
	| 'forward-type-reference'
	| 'empty-enum'
	| 'empty-type'
	| 'invalid-inside-enum'
	| 'invalid-string-length'
	| 'range-has-no-values'
	| 'too-many-dimensions'
	| 'inconsistent-property'
	| 'property-argument-required'
	| 'paramarray-with-optional'
	| 'paramarray-type'
	| 'array-by-value'
	| 'record-by-value'
	| 'optional-record'
	| 'optional-array'
	| 'signature-mismatch'
	| 'no-automation-events'
	| 'own-events'
	| 'invalid-event-name'
	| 'interface-underscore'
	| 'invalid-interface'
	| 'module-as-type'
	| 'project-as-type'
	| 'duplicate-definition'
	| UsageDiagnosticCode;

/** The message VBA's editor shows for each code. */
export const SEMANTIC_MESSAGES: Readonly<Record<SemanticDiagnosticCode, string>> = {
	'variable-not-defined': 'Variable not defined',
	'sub-or-function-not-defined': 'Sub or Function not defined',
	'duplicate-declaration': 'Duplicate declaration in current scope',
	'ambiguous-name': 'Ambiguous name detected',
	'label-not-defined': 'Label not defined',
	'byref-argument-type-mismatch': 'ByRef argument type mismatch',
	'wrong-number-of-arguments': 'Wrong number of arguments or invalid property assignment',
	'argument-not-optional': 'Argument not optional',
	'named-argument-not-found': 'Named argument not found',
	'invalid-use-of-me': 'Invalid use of Me keyword',
	'user-defined-type-not-defined': 'User-defined type not defined',
	'method-or-data-member-not-found': 'Method or data member not found',
	'type-mismatch': 'Type mismatch',
	'expected-array': 'Expected array',
	'invalid-qualifier': 'Invalid qualifier',
	'constant-expression-required': 'Constant expression required',
	'declare-not-supported': 'Declare statements are not supported in this environment',
	'exit-not-allowed': 'Exit {target} not allowed in {others}',
	'exit-not-in-loop': 'Exit {target} not within {loop}',
	'only-valid-in-object-module': 'Only valid in object module',
	'invalid-me': 'Invalid use of Me keyword',
	'constant-assignment': 'Assignment to constant not permitted',
	'for-each-variable': 'For Each control variable must be Variant or Object',
	'for-each-array-variable': 'For Each control variable on arrays must be Variant',
	'record-in-variant':
		'Only user-defined types defined in public object modules can be coerced to or from a variant or passed to late-bound functions',
	'object-required': 'Object required',
	'assign-to-array': "Can't assign to array",
	'expected-function': 'Expected Function or variable',
	'interface-member-missing':
		"Object module needs to implement '{member}' for interface '{interface}'",
	'object-module-public':
		'Constants, fixed-length strings, arrays, user-defined types and Declare statements not allowed as Public members of object modules',
	'object-module-type': 'Cannot define a Public user-defined type within an object module',
	'object-module-record':
		'Private Enum and user-defined types cannot be used as parameters or return types for public procedures, public data members, or fields of public user defined types',
	'duplicate-option': 'Duplicate Option statement',
	'duplicate-deftype': 'Duplicate Deftype statement',
	'deftype-after-declaration': 'Deftype statements must precede declarations',
	'array-already-dimensioned': 'Array already dimensioned',
	'declaration-after-procedure':
		'Only comments may appear after End Sub, End Function, or End Property',
	'option-private-in-object-module': 'Option Private Module not permitted in object module',
	'named-argument-already-specified': 'Named argument already specified',
	'named-arguments-not-allowed': 'Named arguments not allowed',
	'param-array-named-arguments':
		'A procedure with a ParamArray argument cannot be called with named arguments',
	'event-not-found': 'Event not found',
	'syntax-error': 'Syntax error',
	'expected-optional': 'Expected: Optional',
	'expected-type-name': 'Expected: New or type name',
	overflow: 'Overflow',
	'invalid-use-of-new': 'Invalid use of New keyword',
	'invalid-constant-type': 'Invalid data type for constant',
	'circular-dependency': 'Circular dependencies between modules',
	'forward-type-reference': 'Forward reference to user-defined type',
	'empty-enum': 'Empty Enum type not allowed',
	'empty-type': 'User-defined type without members not allowed',
	'invalid-inside-enum': 'Invalid inside Enum',
	'invalid-string-length': 'Invalid length for fixed-length string',
	'range-has-no-values': 'Range has no values',
	'too-many-dimensions': 'Too many dimensions',
	'inconsistent-property':
		'Definitions of property procedures for the same property are inconsistent',
	'property-argument-required': 'Argument required for Property Let or Property Set',
	'paramarray-with-optional': "Can't have paramarrays with optional arguments",
	'paramarray-type': 'ParamArray must be declared as an array of Variant',
	'array-by-value': 'Array argument must be ByRef',
	'record-by-value': 'User-defined type may not be passed ByVal',
	'optional-record': 'Invalid optional parameter type',
	'optional-array': 'Optional argument must be Variant',
	'signature-mismatch':
		'Procedure declaration does not match description of event or procedure having same name',
	'no-automation-events': 'Object does not source Automation events',
	'own-events': 'Cannot handle events for the object specified',
	'invalid-event-name': 'Invalid event name',
	'interface-underscore': 'Bad interface for Implements: method has underscore in name',
	'invalid-interface': 'Interface not valid for Implements',
	'module-as-type': 'A module is not a valid type',
	'project-as-type': 'Expected user-defined type, not project',
	'duplicate-definition': 'Duplicate definition',
	...USAGE_MESSAGES,
};

/** The runtime error an executor raises if it reaches code with this compile error. */
export const SEMANTIC_ERROR_NUMBERS: Readonly<Partial<Record<SemanticDiagnosticCode, number>>> = {
	'sub-or-function-not-defined': 35,
	'wrong-number-of-arguments': 450,
	'argument-not-optional': 449,
	'named-argument-not-found': 448,
	'method-or-data-member-not-found': 438,
	'type-mismatch': 13,
	'expected-array': 13,
	'record-in-variant': 13,
	'object-required': 424,
	'assign-to-array': 13,
	'declare-not-supported': 445,
	'invalid-use-of-object': 91,
	'array-or-record-expected': 13,
	'array-already-dimensioned': 10,
	'wrong-number-of-dimensions': 9,
};

/** A diagnostic of the bound program: a parse diagnostic or a semantic one, with its module. */
export interface BoundDiagnostic {
	/** The name of the module it was found in. */
	readonly module: string;
	/** The parser's or the binder's code. */
	readonly code: VbaDiagnostic['code'] | SemanticDiagnosticCode;
	/** The message, in the VBA editor's wording for binder codes. */
	readonly message: string;
	/** An error stops the module from running; a warning does not. */
	readonly severity: 'error' | 'warning';
	/** The source the problem covers. */
	readonly span: Span;
}

/** Collects diagnostics, capped so hostile input cannot grow the list without bound. */
export class DiagnosticSink {
	readonly items: BoundDiagnostic[] = [];
	constructor(private readonly max = 1000) {}

	add(module: string, code: SemanticDiagnosticCode, span: Span, detail?: string): void {
		if (this.items.length >= this.max) return;
		const message = messageOf(code, detail);
		const severity = code === 'declare-not-supported' ? 'warning' : 'error';
		this.items.push({ module, code, message, severity, span });
	}

	addParsed(module: string, diagnostic: VbaDiagnostic): void {
		if (this.items.length >= this.max) return;
		this.items.push({ ...diagnostic, module });
	}
}

const EXIT_OTHERS: Readonly<Record<string, string>> = {
	Sub: 'Function or Property',
	Function: 'Sub or Property',
	Property: 'Function or Sub',
};

/** The editor's message: the code's text, with its detail appended or filled in. */
function messageOf(code: SemanticDiagnosticCode, detail: string | undefined): string {
	const text = SEMANTIC_MESSAGES[code];
	if (code === 'exit-not-in-loop' && detail)
		return text
			.replace('{target}', detail)
			.replace('{loop}', detail === 'Do' ? 'Do...Loop' : 'For...Next');
	if (code === 'exit-not-allowed' && detail)
		return text
			.replace('{target}', detail)
			.replace('{others}', EXIT_OTHERS[detail] ?? 'this procedure');
	if (code === 'interface-member-missing' && detail) {
		const [member = '', face = ''] = detail.split('|');
		return text.replace('{member}', member).replace('{interface}', face);
	}
	return text + (detail ? `: ${detail}` : '');
}
