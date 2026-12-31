// VBA's library functions ([MS-VBAL] 6.1.2): name, runtime export, calling convention and
// parameters. The parameter names are the documented ones, so named arguments bind.
import { fn, twin, type LibraryFunction } from './entry';

const NUM_FORMAT =
	'Expression NumDigitsAfterDecimal IncludeLeadingDigit UseParensForNegativeNumbers GroupDigits';

/** Public functions of the standard Strings module (MS-VBAL 6.1.2.11). */
export const STRINGS: readonly LibraryFunction[] = [
	fn('Asc', 'asc', 'env', 'String', { returns: 'Integer' }),
	fn('AscB', 'ascB', 'env', 'String', { returns: 'Byte' }),
	fn('AscW', 'ascW', 'env', 'String', { returns: 'Integer' }),
	...twin('Chr', 'chr', 'chr', 'env', 'CharCode'),
	...twin('ChrB', 'chrB', 'chrB', 'env', 'CharCode'),
	...twin('ChrW', 'chrW', 'chrW', 'env', 'CharCode'),
	...twin(
		'Format',
		'format',
		'formatS',
		'env',
		'Expression Format FirstDayOfWeek FirstWeekOfYear',
		{
			required: 1,
		},
	),
	fn('FormatCurrency', 'formatCurrency', 'env', NUM_FORMAT, { required: 1 }),
	fn('FormatNumber', 'formatNumber', 'env', NUM_FORMAT, { required: 1 }),
	fn('FormatPercent', 'formatPercent', 'env', NUM_FORMAT, { required: 1 }),
	fn('FormatDateTime', 'formatDateTime', 'env', 'Expression NamedFormat', { required: 1 }),
	fn('InStr', 'inStr', 'compare', 'Start String1 String2 Compare', {
		required: 2,
		leadingOptional: true,
	}),
	fn('InStrB', 'inStrB', 'compare', 'Start String1 String2 Compare', {
		required: 2,
		leadingOptional: true,
	}),
	fn('InStrRev', 'inStrRev', 'compare', 'StringCheck StringMatch Start Compare', { required: 2 }),
	fn('Join', 'join', 'env', 'SourceArray Delimiter', { required: 1 }),
	...twin('LCase', 'lCase', 'lCaseS', 'env', 'String'),
	...twin('UCase', 'uCase', 'uCaseS', 'env', 'String'),
	...twin('Left', 'left', 'leftS', 'env', 'String Length'),
	...twin('LeftB', 'leftB', 'leftBS', 'env', 'String Length'),
	...twin('Right', 'right', 'rightS', 'env', 'String Length'),
	...twin('RightB', 'rightB', 'rightBS', 'env', 'String Length'),
	...twin('Mid', 'mid', 'midS', 'env', 'String Start Length', { required: 2 }),
	...twin('MidB', 'midB', 'midBS', 'env', 'String Start Length', { required: 2 }),
	fn('Len', 'len', 'env', 'Expression'),
	fn('LenB', 'lenB', 'env', 'Expression'),
	...twin('LTrim', 'lTrim', 'lTrimS', 'env', 'String'),
	...twin('RTrim', 'rTrim', 'rTrimS', 'env', 'String'),
	...twin('Trim', 'trim', 'trimS', 'env', 'String'),
	fn('Replace', 'replace', 'compare', 'Expression Find Replace Start Count Compare', {
		required: 3,
		returns: 'String',
	}),
	...twin('Space', 'space', 'space', 'env', 'Number'),
	fn('Split', 'split', 'compare', 'Expression Delimiter Limit Compare', { required: 1 }),
	fn('StrComp', 'strComp', 'compare', 'String1 String2 Compare', { required: 2 }),
	fn('StrConv', 'strConv', 'env', 'String Conversion LocaleID', { required: 2 }),
	...twin('String', 'string', 'stringS', 'env', 'Number Character'),
	fn('StrReverse', 'strReverse', 'env', 'Expression', { returns: 'String' }),
	fn('Filter', 'filter', 'compare', 'SourceArray Match Include Compare', { required: 2 }),
	fn('WeekdayName', 'weekdayName', 'env', 'Weekday Abbreviate FirstDayOfWeek', { required: 1 }),
	fn('MonthName', 'monthName', 'env', 'Month Abbreviate', { required: 1 }),
];

export const CONVERSION: readonly LibraryFunction[] = [
	...twin('Str', 'str', 'strS', 'env', 'Number'),
	fn('Val', 'val', 'env', 'String', { returns: 'Double' }),
	...twin('Hex', 'hex', 'hexS', 'env', 'Number'),
	...twin('Oct', 'oct', 'octS', 'env', 'Number'),
	fn('CBool', 'cBool', 'conversion', 'Expression', { returns: 'Boolean' }),
	fn('CByte', 'cByte', 'conversion', 'Expression', { returns: 'Byte' }),
	fn('CCur', 'cCur', 'conversion', 'Expression', { returns: 'Currency' }),
	fn('CDate', 'cDate', 'conversion', 'Expression', { returns: 'Date' }),
	fn('CVDate', 'cDate', 'conversion', 'Expression'),
	fn('CDbl', 'cDbl', 'conversion', 'Expression', { returns: 'Double' }),
	fn('CDec', 'cDec', 'conversion', 'Expression'),
	fn('CInt', 'cInt', 'conversion', 'Expression', { returns: 'Integer' }),
	fn('CLng', 'cLng', 'conversion', 'Expression', { returns: 'Long' }),
	fn('CLngLng', 'cLngLng', 'conversion', 'Expression', { returns: 'LongLong' }),
	fn('CLngPtr', 'cLngPtr', 'conversion', 'Expression', { returns: 'LongPtr' }),
	fn('CSng', 'cSng', 'conversion', 'Expression', { returns: 'Single' }),
	fn('CStr', 'cStr', 'conversion', 'Expression', { returns: 'String' }),
	fn('CVar', 'cVar', 'pure', 'Expression', { mayReturnObject: true }),
	fn('CVErr', 'cVErr', 'env', 'Expression'),
	fn('Fix', 'fix', 'env', 'Number'),
	fn('Int', 'int', 'env', 'Number'),
	// Error without an argument is the message of Err.Number: the executor supplies it.
	fn('Error', 'error', 'special', 'ErrorNumber', { required: 0 }),
	fn('Error$', 'error', 'special', 'ErrorNumber', { required: 0, returns: 'String' }),
];

/** Public procedures of the standard Math module (MS-VBAL 6.1.2.10). */
export const MATH: readonly LibraryFunction[] = [
	fn('Abs', 'abs', 'env', 'Number'),
	fn('Atn', 'atn', 'env', 'Number', { returns: 'Double' }),
	fn('Cos', 'cos', 'env', 'Number', { returns: 'Double' }),
	fn('Exp', 'exp', 'env', 'Number', { returns: 'Double' }),
	fn('Log', 'log', 'env', 'Number', { returns: 'Double' }),
	fn('Rnd', 'rnd', 'session', 'Number', { required: 0, returns: 'Single' }),
	fn('Randomize', 'randomize', 'session', 'Number', { required: 0, statement: true }),
	fn('Round', 'round', 'env', 'Number NumDigitsAfterDecimal', { required: 1 }),
	fn('Sgn', 'sgn', 'env', 'Number', { returns: 'Integer' }),
	fn('Sin', 'sin', 'env', 'Number', { returns: 'Double' }),
	fn('Sqr', 'sqr', 'env', 'Number', { returns: 'Double' }),
	fn('Tan', 'tan', 'env', 'Number', { returns: 'Double' }),
];

export const DATES: readonly LibraryFunction[] = [
	fn('Calendar', 'calendar', 'session', '', { returns: 'Integer', setter: 'setCalendar' }),
	fn('Date', 'date', 'session', '', { setter: 'setDate' }),
	fn('Date$', 'dateS', 'session', '', { setter: 'setDate' }),
	fn('Now', 'now', 'session', ''),
	fn('Time', 'time', 'session', '', { setter: 'setTime' }),
	fn('Time$', 'timeS', 'session', '', { setter: 'setTime' }),
	fn('Timer', 'timer', 'session', '', { returns: 'Single' }),
	fn('DateAdd', 'dateAdd', 'env', 'Interval Number Date'),
	fn('DateDiff', 'dateDiff', 'env', 'Interval Date1 Date2 FirstDayOfWeek FirstWeekOfYear', {
		required: 3,
	}),
	fn('DatePart', 'datePart', 'env', 'Interval Date FirstDayOfWeek FirstWeekOfYear', {
		required: 2,
	}),
	fn('DateSerial', 'dateSerial', 'env', 'Year Month Day'),
	fn('DateValue', 'dateValue', 'env', 'Date'),
	fn('TimeSerial', 'timeSerial', 'env', 'Hour Minute Second'),
	fn('TimeValue', 'timeValue', 'env', 'Time'),
	fn('Day', 'day', 'env', 'Date'),
	fn('Month', 'month', 'env', 'Date'),
	fn('Year', 'year', 'env', 'Date'),
	fn('Hour', 'hour', 'env', 'Time'),
	fn('Minute', 'minute', 'env', 'Time'),
	fn('Second', 'second', 'env', 'Time'),
	fn('Weekday', 'weekday', 'env', 'Date FirstDayOfWeek', { required: 1 }),
];

/** Supported public functions of the standard Information module (MS-VBAL 6.1.2.7). */
export const INFORMATION: readonly LibraryFunction[] = [
	fn('IsArray', 'isArray', 'pure', 'VarName', { returns: 'Boolean' }),
	fn('IsDate', 'isDate', 'env', 'Expression', { returns: 'Boolean' }),
	fn('IsEmpty', 'isEmpty', 'pure', 'Expression', { returns: 'Boolean' }),
	fn('IsError', 'isError', 'pure', 'Expression', { returns: 'Boolean' }),
	fn('IsMissing', 'isMissing', 'pure', 'ArgName', { returns: 'Boolean' }),
	fn('IsNull', 'isNull', 'pure', 'Expression', { returns: 'Boolean' }),
	fn('IsNumeric', 'isNumeric', 'env', 'Expression', { returns: 'Boolean' }),
	fn('IsObject', 'isObject', 'pure', 'Expression', { returns: 'Boolean' }),
	fn('IMEStatus', 'imeStatus', 'pure', '', { returns: 'Integer' }),
	fn('TypeName', 'typeName', 'pure', 'VarName', { returns: 'String' }),
	fn('VarType', 'varType', 'pure', 'VarName', { returns: 'Long' }),
	fn('QBColor', 'qbColor', 'pure', 'Color', { returns: 'Long' }),
	fn('RGB', 'rgb', 'pure', 'Red Green Blue', { returns: 'Long' }),
];

const ERL = fn('Erl', null, 'special', '', { returns: 'Long' });

/** Every member of the Information module but the `Err` object. */
export const INFORMATION_MODULE: readonly LibraryFunction[] = [...INFORMATION, ERL];

// These language built-ins are kept by the executor.
const INTRINSICS: readonly LibraryFunction[] = [
	fn('Array', null, 'special', 'ArgList...'),
	fn('LBound', null, 'special', 'ArrayName Dimension', { required: 1, returns: 'Long' }),
	fn('UBound', null, 'special', 'ArrayName Dimension', { required: 1, returns: 'Long' }),
	ERL,
	// The address functions of VBA's hidden module: the executor sees the storage they name.
	fn('VarPtr', null, 'special', 'Ptr', { returns: 'LongPtr' }),
	fn('StrPtr', null, 'special', 'Ptr', { returns: 'LongPtr' }),
	fn('ObjPtr', null, 'special', 'Ptr', { returns: 'LongPtr' }),
];

/** Side-effect-free procedures in the standard Interaction module (MS-VBAL 6.1.2.8). */
export const INTERACTION_EXPRESSIONS: readonly LibraryFunction[] = [
	fn('Choose', 'choose', 'list', 'Index Choice...', { mayReturnObject: true }),
	fn('Switch', 'switchOf', 'list', 'VarExpr...', { mayReturnObject: true }),
	fn('IIf', 'iif', 'env', 'Expression TruePart FalsePart', { mayReturnObject: true }),
	fn('Partition', 'partition', 'env', 'Number Start Stop Interval'),
];

/** Every member of the Interaction module. */
export const INTERACTION: readonly LibraryFunction[] = [
	...INTERACTION_EXPRESSIONS,
	...twin('Environ', 'environ', 'environ', 'session', 'Expression'),
	fn('MsgBox', 'msgBox', 'session', 'Prompt Buttons Title HelpFile Context', {
		required: 1,
		async: true,
	}),
	fn('InputBox', 'inputBox', 'session', 'Prompt Title Default XPos YPos HelpFile Context', {
		required: 1,
		async: true,
	}),
	fn('Beep', 'beep', 'session', '', { statement: true }),
	fn('DoEvents', 'doEvents', 'pure', '', { async: true, returns: 'Integer' }),
	fn('CallByName', 'callByName', 'list', 'Object ProcName CallType Args...', {
		async: true,
		mayReturnObject: true,
	}),
	...twin('Command', 'command', 'command', 'session', ''),
	fn('Shell', 'shell', 'session', 'PathName WindowStyle', { required: 1, async: true }),
	fn('SendKeys', 'sendKeys', 'session', 'String Wait', {
		required: 1,
		async: true,
		statement: true,
	}),
	fn('AppActivate', 'appActivate', 'session', 'Title Wait', {
		required: 1,
		async: true,
		statement: true,
	}),
	fn('CreateObject', 'createObject', 'session', 'Class ServerName', {
		required: 1,
		mayReturnObject: true,
	}),
	fn('GetObject', 'getObject', 'session', 'PathName Class', {
		required: 0,
		async: true,
		mayReturnObject: true,
	}),
	fn('GetSetting', 'getSetting', 'session', 'AppName Section Key Default', {
		required: 3,
		async: true,
	}),
	fn('SaveSetting', 'saveSetting', 'session', 'AppName Section Key Setting', {
		statement: true,
		async: true,
	}),
	fn('DeleteSetting', 'deleteSetting', 'session', 'AppName Section Key', {
		required: 1,
		async: true,
		statement: true,
	}),
	fn('GetAllSettings', 'getAllSettings', 'session', 'AppName Section', { async: true }),
];

/** Public functions of the standard Financial module (MS-VBAL 6.1.2.6). */
export const FINANCIAL: readonly LibraryFunction[] = [
	fn('FV', 'fv', 'env', 'Rate NPer Pmt PV Due', { required: 3, returns: 'Double' }),
	fn('PV', 'pv', 'env', 'Rate NPer Pmt FV Due', { required: 3, returns: 'Double' }),
	fn('Pmt', 'pmt', 'env', 'Rate NPer PV FV Due', { required: 3, returns: 'Double' }),
	fn('IPmt', 'ipmt', 'env', 'Rate Per NPer PV FV Due', { required: 4, returns: 'Double' }),
	fn('PPmt', 'ppmt', 'env', 'Rate Per NPer PV FV Due', { required: 4, returns: 'Double' }),
	fn('NPer', 'nper', 'env', 'Rate Pmt PV FV Due', { required: 3, returns: 'Double' }),
	fn('Rate', 'rate', 'env', 'NPer Pmt PV FV Due Guess', { required: 3, returns: 'Double' }),
	fn('NPV', 'npv', 'env', 'Rate ValueArray', { returns: 'Double' }),
	fn('IRR', 'irr', 'env', 'ValueArray Guess', { required: 1, returns: 'Double' }),
	fn('MIRR', 'mirr', 'env', 'ValueArray FinanceRate ReinvestRate', { returns: 'Double' }),
	fn('SLN', 'sln', 'env', 'Cost Salvage Life', { returns: 'Double' }),
	fn('SYD', 'syd', 'env', 'Cost Salvage Life Period', { returns: 'Double' }),
	fn('DDB', 'ddb', 'env', 'Cost Salvage Life Period Factor', { required: 4, returns: 'Double' }),
];

/**
 * File system functions, over the session's platform (`VbaPlatform.files`; error 445 without
 * one). Those that reach the platform may wait on it.
 */
export const FILES: readonly LibraryFunction[] = [
	...twin('CurDir', 'curDir', 'curDir', 'session', 'Drive', { required: 0 }),
	...twin('Dir', 'dir', 'dir', 'session', 'PathName Attributes', { required: 0, async: true }),
	fn('EOF', 'eof', 'session', 'FileNumber'),
	fn('FileAttr', 'fileAttr', 'session', 'FileNumber ReturnType'),
	fn('FileDateTime', 'fileDateTime', 'session', 'PathName', { async: true }),
	fn('FileLen', 'fileLen', 'session', 'PathName', { async: true }),
	fn('FreeFile', 'freeFile', 'session', 'RangeNumber', { required: 0 }),
	fn('Loc', 'loc', 'session', 'FileNumber'),
	...twin('Input', 'inputChars', 'inputChars', 'session', 'Number FileNumber'),
	...twin('InputB', 'inputBytes', 'inputBytes', 'session', 'Number FileNumber'),
	fn('LOF', 'lof', 'session', 'FileNumber'),
	fn('Seek', 'seek', 'session', 'FileNumber'),
	fn('GetAttr', 'getAttr', 'session', 'PathName', { async: true }),
	fn('ChDir', 'chDir', 'session', 'Path', { statement: true, async: true }),
	fn('ChDrive', 'chDrive', 'session', 'Drive', { statement: true }),
	fn('FileCopy', 'fileCopy', 'session', 'Source Destination', { statement: true, async: true }),
	fn('Kill', 'kill', 'session', 'PathName', { statement: true, async: true }),
	fn('MkDir', 'mkDir', 'session', 'Path', { statement: true, async: true }),
	fn('RmDir', 'rmDir', 'session', 'Path', { statement: true, async: true }),
	fn('SetAttr', 'setAttr', 'session', 'PathName Attributes', { statement: true, async: true }),
	fn('Reset', 'resetFiles', 'session', '', { statement: true, async: true }),
];

/** Every library function, `$` forms included, as the binder and both executors see them. */
export const LIBRARY_FUNCTIONS: readonly LibraryFunction[] = [
	...STRINGS,
	...CONVERSION,
	...MATH,
	...DATES,
	...INFORMATION,
	...INTRINSICS,
	...INTERACTION,
	...FINANCIAL,
	...FILES,
];
