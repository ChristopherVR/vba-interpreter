// VBA's built-in constants ([MS-VBAL] 6.1.1): the vb* enumerations as Long values, the key codes
// (vbKeyA, ...) as Integers and the string constants (vbCrLf, vbTab, ...).
import { scalarType } from '../types';
import type { LibraryConstant } from './entry';
import { LIBRARY_ENUMS } from './enums';

const STRING = scalarType('String');

/** Every number constant of the library, by its canonical name. */
const NUMERIC: ReadonlyMap<string, number> = new Map(
	Object.values(LIBRARY_ENUMS).flatMap((members) => Object.entries(members)),
);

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

const numeric = (name: string, value: number): LibraryConstant => ({
	kind: 'constant',
	name,
	value,
	type: scalarType(Object.hasOwn(LIBRARY_ENUMS.KeyCodeConstants, name) ? 'Integer' : 'Long'),
});

/** Every built-in constant: `vb` enumeration values and key codes as numbers, text as `String`. */
export const LIBRARY_CONSTANTS: readonly LibraryConstant[] = [
	...[...NUMERIC, ['vbObjectError', -2147221504] as const].map(([name, value]) =>
		numeric(name, value),
	),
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

/** The members of each enumeration of VBA's library, for `VbMsgBoxResult.vbYes`. */
export const ENUM_MEMBERS: ReadonlyMap<string, readonly LibraryConstant[]> = new Map(
	Object.entries(LIBRARY_ENUMS).map(([name, members]) => [
		name,
		Object.entries(members).map(([member, value]) => numeric(member, value)),
	]),
);
