// The editor's messages for misused arrays, records, objects and names, following the titles of
// Microsoft's public error pages. `diagnostics.ts` merges them into `SEMANTIC_MESSAGES`.

/** The message of each usage error, by its diagnostic code. */
export const USAGE_MESSAGES = {
	'array-already-dimensioned': 'Array already dimensioned',
	'array-element-type': "Can't change data types of array elements",
	'array-or-record-expected': 'Type mismatch: array or user-defined type expected',
	'expected-procedure-not-module': 'Expected procedure, not module',
	'expected-procedure-not-project': 'Expected procedure, not project or library',
	'expected-procedure-not-record': 'Expected procedure, not user-defined type',
	'expected-procedure-not-variable': 'Expected procedure, not variable',
	'expected-variable-not-enum': 'Expected variable or procedure, not Enum type',
	'expected-variable-not-module': 'Expected variable or procedure, not module',
	'expected-variable-not-project': 'Expected variable or procedure, not project',
	'for-control-in-use': 'For control variable already in use',
	'for-each-group': 'For Each can only iterate over a collection object or an array',
	'for-each-record-array':
		'For Each may not be used on array of user-defined type or fixed-length strings',
	'function-call-target':
		'Function call on left-hand side of assignment must return Variant or Object',
	'invalid-access-mode': 'Invalid Access mode',
	'invalid-paramarray-use': 'Invalid ParamArray use',
	'invalid-redim': 'Invalid ReDim',
	'invalid-use-of-addressof': 'Invalid use of AddressOf operator',
	'invalid-use-of-new': 'Invalid use of New keyword',
	'invalid-use-of-object': 'Invalid use of object',
	'lset-target': 'LSet allowed only on strings and user-defined types',
	'range-has-no-values': 'Range has no values',
	'record-array-in-variant':
		"Can't assign or coerce array of fixed-length string or user-defined type to Variant",
	'rset-target': 'RSet allowed only on strings',
	'too-many-dimensions': 'Too many dimensions',
	'type-character-mismatch': 'Type-declaration character does not match declared data type',
	'type-character-not-allowed': 'Type-declaration character not allowed',
	'type-character-required': 'Type-declaration character required',
	'variable-required': "Variable required - can't assign to this expression",
	'with-object': 'With object must be user-defined type, Object, or Variant',
	'write-only-property': "Property Get can't be executed on write-only property",
	'wrong-number-of-dimensions': 'Wrong number of dimensions',
} as const;

/** The compile errors for misused arrays, records, objects and names. */
export type UsageDiagnosticCode = keyof typeof USAGE_MESSAGES;
