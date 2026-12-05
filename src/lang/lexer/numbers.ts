import type { NumberLiteralType, TypeSuffix } from '../tokens';

/** The result of reading a number literal. */
export interface NumberScan {
	readonly end: number;
	readonly value: number;
	readonly bigValue: string | null;
	readonly literalType: NumberLiteralType;
	readonly radix: 8 | 10 | 16;
	readonly suffix: TypeSuffix | null;
	readonly integral: boolean;
	/** A problem to report; the token is still produced. */
	readonly error?: { readonly code: 'overflow' | 'invalid-number'; readonly message: string };
}

const SUFFIX_TYPE: Readonly<Record<string, NumberLiteralType>> = {
	'%': 'Integer',
	'&': 'Long',
	'^': 'LongLong',
	'!': 'Single',
	'#': 'Double',
	'@': 'Currency',
};

/** Digits past which an integer cannot fit any VBA type, so BigInt is never asked to parse more. */
const MAX_INTEGER_DIGITS = 40;

/**
 * Whether the character after a `&` or `^` that follows a literal or name starts an operand, in
 * which case the character is the operator, not a type suffix (`a&b` is concatenation).
 */
export function startsOperand(ch: string): boolean {
	return /^[\p{L}\p{N}_(.[\]"&#]$/u.test(ch);
}

/** The type suffix at `at`, if the character there is one in this position. */
export function readSuffix(source: string, at: number, allowBang: boolean): TypeSuffix | null {
	const ch = source.charAt(at);
	if (ch === '%' || ch === '@' || ch === '$' || ch === '#') return ch;
	if (ch === '!') {
		const next = source.charAt(at + 1);
		return allowBang && !/^[\p{L}_[]$/u.test(next) ? '!' : null;
	}
	if (ch === '&' || ch === '^') return startsOperand(source.charAt(at + 1)) ? null : ch;
	return null;
}

const INT16 = 32_768n;
const INT32 = 2_147_483_648n;
const INT64 = 9_223_372_036_854_775_808n;

function wrap(value: bigint, bits: 16 | 32 | 64): bigint {
	const size = 1n << BigInt(bits);
	const half = size >> 1n;
	return value >= half ? value - size : value;
}

function bigResult(value: bigint): { value: number; bigValue: string | null } {
	const n = Number(value);
	return { value: n, bigValue: Number.isSafeInteger(n) ? null : value.toString() };
}

/** Reads `&H...` or `&O...`/`&...` at `start` (the `&`). Returns null when it is not one. */
export function readRadixNumber(source: string, start: number): NumberScan | null {
	const marker = source.charAt(start + 1);
	let radix: 8 | 16;
	let i: number;
	if (marker === 'h' || marker === 'H') {
		radix = 16;
		i = start + 2;
	} else if (marker === 'o' || marker === 'O') {
		radix = 8;
		i = start + 2;
	} else if (marker >= '0' && marker <= '7') {
		radix = 8;
		i = start + 1;
	} else return null;
	const digitsStart = i;
	const pattern = radix === 16 ? /[0-9a-fA-F]/ : /[0-7]/;
	while (i < source.length && pattern.test(source.charAt(i))) i++;
	if (i === digitsStart) return null;
	const digits = source.slice(digitsStart, i);
	const suffix = readSuffix(source, i, true);
	const end = suffix ? i + 1 : i;
	const tooLong = digits.replace(/^0+/, '').length > (radix === 16 ? 16 : 22);
	const unsigned = tooLong ? 0n : BigInt(radix === 16 ? `0x${digits}` : `0o${digits}`);
	const overflow = (message = 'Overflow'): NumberScan => ({
		end,
		value: 0,
		bigValue: null,
		literalType: suffix ? (SUFFIX_TYPE[suffix] ?? 'Long') : 'Long',
		radix,
		suffix,
		integral: true,
		error: { code: 'overflow', message },
	});
	if (tooLong || unsigned >= 1n << 64n) return overflow();
	if (suffix === '$')
		return overflow('Type-declaration character does not match declared data type');
	let literalType: NumberLiteralType;
	let signed: bigint;
	if (suffix === '%') {
		if (unsigned >= 1n << 16n) return overflow();
		literalType = 'Integer';
		signed = wrap(unsigned, 16);
	} else if (suffix === '^') {
		literalType = 'LongLong';
		signed = wrap(unsigned, 64);
	} else if (suffix === null && unsigned < 1n << 16n) {
		literalType = 'Integer';
		signed = wrap(unsigned, 16);
	} else if (unsigned < 1n << 32n) {
		literalType = suffix ? (SUFFIX_TYPE[suffix] ?? 'Long') : 'Long';
		signed = wrap(unsigned, 32);
	} else if (suffix === null) {
		literalType = 'LongLong';
		signed = wrap(unsigned, 64);
	} else return overflow();
	return { end, ...bigResult(signed), literalType, radix, suffix, integral: true };
}

/** Reads a decimal integer or floating literal at `start` (a digit, or `.` before a digit). */
export function readDecimalNumber(source: string, start: number): NumberScan {
	let i = start;
	const digits = () => {
		while (i < source.length && source.charCodeAt(i) >= 48 && source.charCodeAt(i) <= 57) i++;
	};
	digits();
	let integral = true;
	let exponentD = false;
	if (source.charAt(i) === '.' && /[0-9]/.test(source.charAt(i + 1) || 'x')) {
		integral = false;
		i++;
		digits();
	} else if (source.charAt(i) === '.' && i > start && !/[\p{L}_[]/u.test(source.charAt(i + 1))) {
		// `1.` is the Double 1
		integral = false;
		i++;
	}
	const e = source.charAt(i);
	if (/[eEdD]/.test(e)) {
		let j = i + 1;
		if (source.charAt(j) === '+' || source.charAt(j) === '-') j++;
		if (/[0-9]/.test(source.charAt(j))) {
			integral = false;
			exponentD = e === 'd' || e === 'D';
			i = j;
			digits();
		}
	}
	const text = source.slice(start, i).replace(/[dD]/, 'e');
	const suffix = readSuffix(source, i, true);
	const end = suffix ? i + 1 : i;
	const fail = (code: 'overflow' | 'invalid-number', message: string): NumberScan => ({
		end,
		value: 0,
		bigValue: null,
		literalType: 'Double',
		radix: 10,
		suffix,
		integral,
		error: { code, message },
	});
	if (suffix === '$')
		return fail('invalid-number', 'Type-declaration character does not match declared data type');
	if (!integral || exponentD || suffix === '!' || suffix === '#' || suffix === '@') {
		if (suffix === '%' || suffix === '&' || suffix === '^')
			return fail('invalid-number', 'Type-declaration character does not match declared data type');
		const value = Number(text);
		if (!Number.isFinite(value)) return fail('overflow', 'Overflow');
		const literalType = suffix ? (SUFFIX_TYPE[suffix] ?? 'Double') : 'Double';
		if (literalType === 'Single' && Math.abs(value) > 3.402823466e38)
			return fail('overflow', 'Overflow');
		if (literalType === 'Currency' && Math.abs(value) > 922_337_203_685_477.5807)
			return fail('overflow', 'Overflow');
		return { end, value, bigValue: null, literalType, radix: 10, suffix, integral };
	}
	const stripped = text.replace(/^0+(?=\d)/, '');
	if (stripped.length > MAX_INTEGER_DIGITS) {
		if (suffix) return fail('overflow', 'Overflow');
		const value = Number(text);
		return { end, value, bigValue: null, literalType: 'Double', radix: 10, suffix, integral };
	}
	const big = BigInt(stripped);
	const limit = suffix === '%' ? INT16 : suffix === '&' ? INT32 : suffix === '^' ? INT64 : null;
	if (limit !== null) {
		if (big >= limit) return fail('overflow', 'Overflow');
		return {
			end,
			...bigResult(big),
			literalType: SUFFIX_TYPE[suffix as string] ?? 'Long',
			radix: 10,
			suffix,
			integral,
		};
	}
	const literalType: NumberLiteralType = big < INT16 ? 'Integer' : big < INT32 ? 'Long' : 'Double';
	return { end, value: Number(big), bigValue: null, literalType, radix: 10, suffix, integral };
}
