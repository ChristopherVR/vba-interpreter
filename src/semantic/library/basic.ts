import { scalarType } from '../types';
import { fn, type LibraryFunction, type LibraryConstant } from './entry';

/** Unqualified functions added or replaced by plain Basic. Qualified VBA
 * members and the VBA library catalogue retain their original meanings. */
export const BASIC_FUNCTIONS: readonly LibraryFunction[] = [
	fn('DimArray', 'basicDimArray', 'special', 'ArgumentList...'),
	fn('CInt', 'basicCInt', 'env', 'Expression', { returns: 'Integer' }),
	fn('DateSerial', 'basicDateSerial', 'env', 'Year Month Day'),
	fn('CDateFromIso', 'basicCDateFromIso', 'env', 'String', { returns: 'Date' }),
	fn('CDateToIso', 'basicCDateToIso', 'env', 'Number', { returns: 'String' }),
	fn('InStr', 'basicInStr', 'env', 'Start String1 String2 Compare', {
		required: 2,
		leadingOptional: true,
	}),
	fn('Replace', 'basicReplace', 'env', 'Expression Find Replace Start Count Compare', {
		required: 3,
		returns: 'String',
	}),
	fn('StrComp', 'basicStrComp', 'compare', 'String1 String2 Compare', { required: 2 }),
	fn('RGB', 'basicRgb', 'env', 'Red Green Blue', { returns: 'Long' }),
	fn('Red', 'basicRed', 'env', 'ColorNumber', { returns: 'Integer' }),
	fn('Green', 'basicGreen', 'env', 'Color', { returns: 'Integer' }),
	fn('Blue', 'basicBlue', 'env', 'Color', { returns: 'Integer' }),
];

/** Plain Basic type codes usable in VarType comparisons. */
export const BASIC_CONSTANTS: readonly LibraryConstant[] = [
	'V_EMPTY',
	'V_NULL',
	'V_INTEGER',
	'V_LONG',
	'V_SINGLE',
	'V_DOUBLE',
	'V_CURRENCY',
	'V_DATE',
	'V_STRING',
].map((name, value) => ({ kind: 'constant', name, value, type: scalarType('Integer') }));

export const basicEntries: ReadonlyMap<string, LibraryFunction | LibraryConstant> = new Map(
	[...BASIC_FUNCTIONS, ...BASIC_CONSTANTS].map((entry) => [entry.name.toLowerCase(), entry]),
);
