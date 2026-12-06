// The type and value of a number literal ([MS-VBAL] 3.3.2), with the limits observed in the VBA
// editor (see `__fixtures__/office-literals.json`): a literal that does not fit its type, or a
// suffix that does not fit its form, is a Syntax error.
import type { ExactDecimal, NumberLiteralType, TypeSuffix } from '../tokens';
import type { DecimalNumberText, NumberText, RadixNumberText } from './numbers';

/** What a number literal means. */
export interface TypedNumber {
	readonly value: number;
	/** The exact decimal text of a LongLong outside the safe integer range. */
	readonly bigValue: string | null;
	/** The exact value of a Currency literal, in ten-thousandths. */
	readonly exact: ExactDecimal | null;
	readonly literalType: NumberLiteralType;
	readonly radix: 8 | 10 | 16;
	readonly suffix: TypeSuffix | null;
	/** Whether it is written as a whole number (no point, no exponent). */
	readonly integral: boolean;
	/** Why the literal is a Syntax error: out of range, or a suffix its form cannot take. */
	readonly error: 'overflow' | 'invalid-number' | null;
}

/** The message VBA gives for every malformed or out-of-range number literal. */
export const LITERAL_SYNTAX_ERROR = 'Syntax error';

const SUFFIX_TYPE: Readonly<Record<TypeSuffix, NumberLiteralType | null>> = {
	'%': 'Integer',
	'&': 'Long',
	'^': 'LongLong',
	'!': 'Single',
	'#': 'Double',
	'@': 'Currency',
	$: null,
};

const INTEGER_BITS: Readonly<Partial<Record<NumberLiteralType, 16 | 32 | 64>>> = {
	Integer: 16,
	Long: 32,
	LongLong: 64,
};

/** Significant digits past which no literal of the radix fits 64 bits (bounds BigInt parsing). */
const MAX_DIGITS: Readonly<Record<8 | 10 | 16, number>> = { 8: 22, 10: 20, 16: 16 };

/** The largest Currency, in ten-thousandths. */
const MAX_CURRENCY = 9_223_372_036_854_775_807n;

/** Types a scanned number literal. */
export function typeNumberLiteral(text: NumberText): TypedNumber {
	return text.kind === 'radix' ? typeRadix(text) : typeDecimal(text);
}

function failed(text: NumberText, error: 'overflow' | 'invalid-number'): TypedNumber {
	const type = text.suffix === null ? null : SUFFIX_TYPE[text.suffix];
	return {
		value: 0,
		bigValue: null,
		exact: null,
		literalType: type ?? (text.kind === 'radix' ? 'Long' : 'Double'),
		radix: text.kind === 'radix' ? text.radix : 10,
		suffix: text.suffix,
		integral: text.kind === 'radix' || (text.fraction === null && text.exponent === null),
		error,
	};
}

function integer(
	value: bigint,
	literalType: NumberLiteralType,
	radix: 8 | 10 | 16,
	suffix: TypeSuffix | null,
): TypedNumber {
	const n = Number(value);
	return {
		value: n,
		bigValue: Number.isSafeInteger(n) ? null : value.toString(),
		exact: null,
		literalType,
		radix,
		suffix,
		integral: true,
		error: null,
	};
}

/** The unsigned value of a digit string, or null when it has more digits than any type holds. */
function unsignedValue(digits: string, radix: 8 | 10 | 16): bigint | null {
	const significant = digits.replace(/^0+/, '') || '0';
	if (significant.length > MAX_DIGITS[radix]) return null;
	const prefix = radix === 16 ? '0x' : radix === 8 ? '0o' : '';
	return BigInt(prefix + significant);
}

/** Two's complement: the signed value of the low `bits` bits. */
function wrap(value: bigint, bits: 16 | 32 | 64): bigint {
	const size = 1n << BigInt(bits);
	return value >= size >> 1n ? value - size : value;
}

// `&H` and `&O` literals take only the integer suffixes. Without one they are Integer below
// 2^16, Long below 2^32 and a Syntax error above; the bits wrap to a negative number. A LongLong
// octal literal does not wrap: it must stay below 2^63.
function typeRadix(text: RadixNumberText): TypedNumber {
	const declared = text.suffix === null ? null : SUFFIX_TYPE[text.suffix];
	const bits = declared ? INTEGER_BITS[declared] : undefined;
	if (text.suffix !== null && bits === undefined) return failed(text, 'invalid-number');
	const unsigned = unsignedValue(text.digits, text.radix);
	if (unsigned === null) return failed(text, 'overflow');
	const literalType: NumberLiteralType | null =
		declared ?? (unsigned < 1n << 16n ? 'Integer' : unsigned < 1n << 32n ? 'Long' : null);
	const width = literalType ? INTEGER_BITS[literalType] : undefined;
	if (!literalType || !width) return failed(text, 'overflow');
	const limit = width === 64 && text.radix === 8 ? 1n << 63n : 1n << BigInt(width);
	if (unsigned >= limit) return failed(text, 'overflow');
	return integer(wrap(unsigned, width), literalType, text.radix, text.suffix);
}

// A whole decimal number without a suffix is Integer below 32768, Long below 2^31 and Double
// above. `%`, `&` and `^` need a whole number in range; `@` is exact to four decimals.
function typeDecimal(text: DecimalNumberText): TypedNumber {
	const integral = text.fraction === null && text.exponent === null;
	if (text.suffix === '$') return failed(text, 'invalid-number');
	const declared = text.suffix === null ? null : SUFFIX_TYPE[text.suffix];
	const bits = declared ? INTEGER_BITS[declared] : undefined;
	if (declared && bits) {
		if (!integral) return failed(text, 'invalid-number');
		const value = unsignedValue(text.integer, 10);
		if (value === null || value >= 1n << BigInt(bits - 1)) return failed(text, 'overflow');
		return integer(value, declared, 10, text.suffix);
	}
	if (declared === 'Currency') return currency(text);
	if (declared === null && integral) {
		const value = unsignedValue(text.integer, 10);
		if (value !== null && value < 1n << 31n)
			return integer(value, value < 32_768n ? 'Integer' : 'Long', 10, null);
	}
	const value = Number(floatingText(text));
	const literalType = declared ?? 'Double';
	const stored = literalType === 'Single' ? Math.fround(value) : value;
	if (!Number.isFinite(stored)) return failed(text, 'overflow');
	return {
		value: stored,
		bigValue: null,
		exact: null,
		literalType,
		radix: 10,
		suffix: text.suffix,
		integral,
		error: null,
	};
}

function floatingText(text: DecimalNumberText): string {
	const fraction = text.fraction ? `.${text.fraction}` : '';
	return `${text.integer || '0'}${fraction}${text.exponent ? `e${text.exponent.value}` : ''}`;
}

function currency(text: DecimalNumberText): TypedNumber {
	const scaled = currencyUnits(text);
	if (scaled === null) return failed(text, 'overflow');
	return {
		value: Number(scaled) / 10_000,
		bigValue: null,
		exact: { mantissa: scaled.toString(), scale: 4 },
		literalType: 'Currency',
		radix: 10,
		suffix: text.suffix,
		integral: text.fraction === null && text.exponent === null,
		error: null,
	};
}

/**
 * The literal in ten-thousandths, rounded half to even as the VBA editor does (`1.23465@` is
 * 1.2346), or null when it is beyond the Currency range.
 */
export function currencyUnits(text: DecimalNumberText): bigint | null {
	const fraction = text.fraction ?? '';
	const digits = (text.integer + fraction).replace(/^0+/, '');
	if (digits === '') return 0n;
	const shift = Number(text.exponent?.value ?? '0') - fraction.length + 4;
	let units: bigint;
	if (shift >= 0) {
		if (digits.length + shift > 19) return null;
		units = BigInt(digits) * 10n ** BigInt(shift);
	} else {
		const drop = -shift;
		if (drop > digits.length) return 0n;
		const kept = BigInt(digits.slice(0, digits.length - drop) || '0');
		const rest = digits.slice(digits.length - drop);
		const first = rest.charAt(0);
		const roundUp =
			first > '5' || (first === '5' && (/[1-9]/.test(rest.slice(1)) || kept % 2n === 1n));
		units = roundUp ? kept + 1n : kept;
	}
	return units > MAX_CURRENCY ? null : units;
}
