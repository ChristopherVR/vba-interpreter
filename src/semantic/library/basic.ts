import { fn, type LibraryFunction } from './entry';

/** Unqualified functions added or replaced by plain Basic. Qualified VBA
 * members and the VBA library catalogue retain their original meanings. */
export const BASIC_FUNCTIONS: readonly LibraryFunction[] = [
	fn('RGB', 'basicRgb', 'env', 'Red Green Blue', { returns: 'Long' }),
	fn('Red', 'basicRed', 'env', 'ColorNumber', { returns: 'Integer' }),
	fn('Green', 'basicGreen', 'env', 'Color', { returns: 'Integer' }),
	fn('Blue', 'basicBlue', 'env', 'Color', { returns: 'Integer' }),
];

export const basicFunctions: ReadonlyMap<string, LibraryFunction> = new Map(
	BASIC_FUNCTIONS.map((entry) => [entry.name.toLowerCase(), entry]),
);
