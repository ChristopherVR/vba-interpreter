// The reserved identifiers of [MS-VBAL] 3.3.5.2, lower-cased. A word in one of these sets is
// lexed with its `keyword`; contextual words (Explicit, Binary, Step, Lib, Alias, PtrSafe, ...)
// stay plain identifiers and the parser recognises them by name where the grammar expects them.

const words = (list: string): ReadonlySet<string> => new Set(list.toLowerCase().split(/\s+/));

/** Statement keywords. */
export const STATEMENT_KEYWORDS =
	words(`Call Case Close Const Declare DefBool DefByte DefCur DefDate
	DefDbl DefInt DefLng DefLngLng DefLngPtr DefObj DefSng DefStr DefVar Dim Do Else ElseIf End EndIf
	Enum Erase Event Exit For Friend Function Get Global GoSub GoTo If Implements Input Let Lock Loop
	LSet Next On Open Option Print Private Public Put RaiseEvent ReDim Resume Return RSet Seek Select
	Set Static Stop Sub Type Unlock Wend While With Write`);

/** Marker keywords. */
export const MARKER_KEYWORDS =
	words(`Any As ByRef ByVal Case Each Else In New Shared Until WithEvents
	Write Optional ParamArray Preserve Spc Tab Then To`);

/** Operator identifiers. */
export const OPERATOR_KEYWORDS = words('AddressOf And Eqv Imp Is Like New Mod Not Or TypeOf Xor');

/** Special forms: reserved, but used in expressions as function names. */
export const SPECIAL_FORMS = words('Array Circle Input InputB LBound Scale UBound');

/** Reserved type names. */
export const TYPE_KEYWORDS = words(`Boolean Byte Currency Date Double Integer Long LongLong LongPtr
	Single String Variant`);

/** Literal identifiers. */
export const LITERAL_KEYWORDS = words('True False Nothing Empty Null');

/** Reserved names: built-in functions and objects, valid as simple names in expressions. */
export const RESERVED_NAMES = words(`Abs CBool CByte CCur CDate CDbl CDec CInt CLng CLngLng CLngPtr
	CSng CStr CVar CVErr Date Debug DoEvents Fix Int Len LenB Me PSet Sgn String`);

/** Reserved for the implementation, or for future use. */
export const OTHER_RESERVED = words(`Attribute LINEINPUT VB_Base VB_Control VB_Creatable
	VB_Customizable VB_Description VB_Exposed VB_Ext_KEY VB_GlobalNameSpace VB_HelpID VB_Invoke_Func
	VB_Invoke_Property VB_Invoke_PropertyPut VB_Invoke_PropertyPutRef VB_MemberFlags VB_Name
	VB_PredeclaredId VB_ProcData VB_TemplateDerived VB_UserMemId VB_VarDescription VB_VarHelpID
	VB_VarMemberFlags VB_VarProcData VB_VarUserMemId CDecl Decimal DefDec Rem`);

const ALL = new Set<string>([
	...STATEMENT_KEYWORDS,
	...MARKER_KEYWORDS,
	...OPERATOR_KEYWORDS,
	...SPECIAL_FORMS,
	...TYPE_KEYWORDS,
	...LITERAL_KEYWORDS,
	...RESERVED_NAMES,
	'attribute',
	'cdecl',
	'decimal',
	'defdec',
	'rem',
]);

/** The keyword a word is, lower-cased, or undefined when it is not reserved. */
export function keywordOf(lowerName: string): string | undefined {
	return ALL.has(lowerName) ? lowerName : undefined;
}

/**
 * Reserved words that are still valid as a simple name in an expression: built-in functions,
 * special forms and the type names that double as conversion or constant functions.
 */
export const EXPRESSION_NAMES = new Set<string>([
	...SPECIAL_FORMS,
	...RESERVED_NAMES,
	'string',
	'date',
	'seek',
	'decimal',
]);

/** The built-in type names an `As` clause recognises, by lower-cased name. */
export const BUILTIN_TYPES: ReadonlyMap<string, BuiltinTypeName> = new Map(
	(
		[
			'Boolean',
			'Byte',
			'Currency',
			'Date',
			'Decimal',
			'Double',
			'Integer',
			'Long',
			'LongLong',
			'LongPtr',
			'Object',
			'Single',
			'String',
			'Variant',
			'Any',
		] as const
	).map((name) => [name.toLowerCase(), name]),
);

/** The name of a built-in VBA data type, in its canonical spelling. */
export type BuiltinTypeName =
	| 'Boolean'
	| 'Byte'
	| 'Currency'
	| 'Date'
	| 'Decimal'
	| 'Double'
	| 'Integer'
	| 'Long'
	| 'LongLong'
	| 'LongPtr'
	| 'Object'
	| 'Single'
	| 'String'
	| 'Variant'
	| 'Any';
