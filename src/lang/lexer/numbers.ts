import type { TypeSuffix } from '../tokens';
import { isDigit } from './scanner';
import { readSuffix } from './suffix';

/** The written parts of a `&H...` or `&O...`/`&...` literal ([MS-VBAL] 3.3.2). */
export interface RadixNumberText {
	readonly kind: 'radix';
	readonly radix: 8 | 16;
	/** The digits after the prefix, as written. */
	readonly digits: string;
	readonly suffix: TypeSuffix | null;
	/** The offset after the literal (and its suffix). */
	readonly end: number;
}

/** The written parts of a decimal literal: `12`, `1.5`, `.5`, `1.`, `1E3`, `1.e-2`, `2D2`. */
export interface DecimalNumberText {
	readonly kind: 'decimal';
	/** The digits before the point (may be empty: `.5`). */
	readonly integer: string;
	/** The digits after the point, or null without a point. `1.` has an empty fraction. */
	readonly fraction: string | null;
	/** The exponent after `E` or `D`: an optional sign and digits. */
	readonly exponent: { readonly marker: 'E' | 'D'; readonly value: string } | null;
	readonly suffix: TypeSuffix | null;
	readonly end: number;
}

export type NumberText = RadixNumberText | DecimalNumberText;

const HEX_DIGIT = /[0-9a-fA-F]/;
const OCTAL_DIGIT = /[0-7]/;

/** Scans `&H...`, `&O...` or `&...` (octal) at `start` (the `&`); null when it is not one. */
export function scanRadixNumber(source: string, start: number): RadixNumberText | null {
	const marker = source.charAt(start + 1).toUpperCase();
	const prefixed = marker === 'H' || marker === 'O';
	if (!prefixed && !OCTAL_DIGIT.test(marker)) return null;
	const radix = marker === 'H' ? 16 : 8;
	const pattern = radix === 16 ? HEX_DIGIT : OCTAL_DIGIT;
	const digitsStart = prefixed ? start + 2 : start + 1;
	let i = digitsStart;
	while (i < source.length && pattern.test(source.charAt(i))) i++;
	if (i === digitsStart) return null;
	const suffix = readSuffix(source, i);
	return {
		kind: 'radix',
		radix,
		digits: source.slice(digitsStart, i),
		suffix,
		end: suffix ? i + 1 : i,
	};
}

/** Scans a decimal literal at `start` (a digit, or `.` before a digit). */
export function scanDecimalNumber(source: string, start: number): DecimalNumberText {
	let i = start;
	const digits = (): string => {
		const from = i;
		while (i < source.length && isDigit(source.charAt(i))) i++;
		return source.slice(from, i);
	};
	/** Whether an exponent (`E` or `D`, an optional sign, a digit) starts at `at`. */
	const exponentAt = (at: number): boolean => {
		if (!/[eEdD]/.test(source.charAt(at))) return false;
		const sign = source.charAt(at + 1) === '+' || source.charAt(at + 1) === '-' ? 1 : 0;
		return isDigit(source.charAt(at + 1 + sign));
	};
	const integer = digits();
	let fraction: string | null = null;
	if (source.charAt(i) === '.') {
		const after = source.charAt(i + 1);
		// `1.5`, `.5`, `1.` and `1.e5` are numbers; in `1.Name` the point is not a fraction.
		if (isDigit(after) || (integer !== '' && (!/[\p{L}_[]/u.test(after) || exponentAt(i + 1)))) {
			i++;
			fraction = digits();
		}
	}
	let exponent: DecimalNumberText['exponent'] = null;
	if (exponentAt(i)) {
		const marker = source.charAt(i).toUpperCase() === 'D' ? 'D' : 'E';
		i++;
		const from = i;
		if (source.charAt(i) === '+' || source.charAt(i) === '-') i++;
		digits();
		exponent = { marker, value: source.slice(from, i) };
	}
	const suffix = readSuffix(source, i);
	return { kind: 'decimal', integer, fraction, exponent, suffix, end: suffix ? i + 1 : i };
}
