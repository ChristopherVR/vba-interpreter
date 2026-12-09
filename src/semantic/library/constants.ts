// VBA's built-in constants ([MS-VBAL] 6.1.1): the vb* enumerations as Long values and the string
// constants (vbCrLf, vbTab, ...).
import { scalarType } from '../types';
import type { LibraryConstant } from './entry';

const LONG = scalarType('Long');
const STRING = scalarType('String');

const NUMERIC: Readonly<Record<string, number>> = {
	// VbCompareMethod, VbTriState
	vbUseCompareOption: -1,
	vbBinaryCompare: 0,
	vbTextCompare: 1,
	vbDatabaseCompare: 2,
	vbTrue: -1,
	vbFalse: 0,
	vbUseDefault: -2,
	// VbVarType
	vbEmpty: 0,
	vbNull: 1,
	vbInteger: 2,
	vbLong: 3,
	vbSingle: 4,
	vbDouble: 5,
	vbCurrency: 6,
	vbDate: 7,
	vbString: 8,
	vbObject: 9,
	vbError: 10,
	vbBoolean: 11,
	vbVariant: 12,
	vbDataObject: 13,
	vbDecimal: 14,
	vbByte: 17,
	vbLongLong: 20,
	vbUserDefinedType: 36,
	vbArray: 8192,
	// VbDayOfWeek, VbFirstWeekOfYear
	vbUseSystemDayOfWeek: 0,
	vbSunday: 1,
	vbMonday: 2,
	vbTuesday: 3,
	vbWednesday: 4,
	vbThursday: 5,
	vbFriday: 6,
	vbSaturday: 7,
	vbUseSystem: 0,
	vbFirstJan1: 1,
	vbFirstFourDays: 2,
	vbFirstFullWeek: 3,
	// VbDateTimeFormat
	vbGeneralDate: 0,
	vbLongDate: 1,
	vbShortDate: 2,
	vbLongTime: 3,
	vbShortTime: 4,
	// VbStrConv
	vbUpperCase: 1,
	vbLowerCase: 2,
	vbProperCase: 3,
	vbWide: 4,
	vbNarrow: 8,
	vbKatakana: 16,
	vbHiragana: 32,
	vbUnicode: 64,
	vbFromUnicode: 128,
	// VbMsgBoxStyle, VbMsgBoxResult
	vbOKOnly: 0,
	vbOKCancel: 1,
	vbAbortRetryIgnore: 2,
	vbYesNoCancel: 3,
	vbYesNo: 4,
	vbRetryCancel: 5,
	vbCritical: 16,
	vbQuestion: 32,
	vbExclamation: 48,
	vbInformation: 64,
	vbDefaultButton1: 0,
	vbDefaultButton2: 256,
	vbDefaultButton3: 512,
	vbDefaultButton4: 768,
	vbApplicationModal: 0,
	vbSystemModal: 4096,
	vbMsgBoxHelpButton: 16384,
	vbMsgBoxSetForeground: 65536,
	vbMsgBoxRight: 524288,
	vbMsgBoxRtlReading: 1048576,
	vbOK: 1,
	vbCancel: 2,
	vbAbort: 3,
	vbRetry: 4,
	vbIgnore: 5,
	vbYes: 6,
	vbNo: 7,
	// VbCallType
	vbMethod: 1,
	vbGet: 2,
	vbLet: 4,
	vbSet: 8,
	// VbFileAttribute, VbAppWinStyle
	vbNormal: 0,
	vbReadOnly: 1,
	vbHidden: 2,
	vbSystem: 4,
	vbVolume: 8,
	vbDirectory: 16,
	vbArchive: 32,
	vbAlias: 64,
	vbHide: 0,
	vbNormalFocus: 1,
	vbMinimizedFocus: 2,
	vbMaximizedFocus: 3,
	vbNormalNoFocus: 4,
	vbMinimizedNoFocus: 6,
	// ColorConstants, vbObjectError
	vbBlack: 0x0,
	vbRed: 0xff,
	vbGreen: 0xff00,
	vbYellow: 0xffff,
	vbBlue: 0xff0000,
	vbMagenta: 0xff00ff,
	vbCyan: 0xffff00,
	vbWhite: 0xffffff,
	vbObjectError: -2147221504,
};

const TEXT: Readonly<Record<string, string>> = {
	vbCr: '\r',
	vbLf: '\n',
	vbCrLf: '\r\n',
	vbNewLine: '\r\n',
	vbNullChar: '\0',
	vbNullString: '',
	vbTab: '\t',
	vbBack: '\b',
	vbFormFeed: '\f',
	vbVerticalTab: '\v',
};

/** Every built-in constant: the `vb` enumeration values as `Long`, the text ones as `String`. */
export const LIBRARY_CONSTANTS: readonly LibraryConstant[] = [
	...Object.entries(NUMERIC).map(([name, value]): LibraryConstant => ({
		kind: 'constant',
		name,
		value,
		type: LONG,
	})),
	...Object.entries(TEXT).map(([name, value]): LibraryConstant => ({
		kind: 'constant',
		name,
		value,
		type: STRING,
	})),
];

/** Public constants of the predefined Constants module (MS-VBAL 6.1.2.2), not enum members. */
export const CONSTANTS_MODULE = LIBRARY_CONSTANTS.filter(
	(entry) => typeof entry.value === 'string' || entry.name === 'vbObjectError',
);
