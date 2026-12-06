// Numbers as text under the regional settings ([MS-VBAL] 5.5.1.2.4); parsing is numparse.ts.
import type { VbaLocale } from './locale';

/**
 * A double or single as VBA's `CStr` writes it: at most `maxDigits` (15 or 7) significant digits,
 * trailing zeros removed, scientific notation (`1.5E+20`, `1E-07`) when the digits do not fit.
 */
export function floatToStr(x: number, maxDigits = 15, decimal = '.'): string {
	// Office keeps the sign of a negative zero: CStr(-0#) is "-0".
	if (x === 0) return Object.is(x, -0) ? '-0' : '0';
	if (Number.isNaN(x)) return '-1.#IND';
	if (!Number.isFinite(x)) return x > 0 ? '1.#INF' : '-1.#INF';
	const [mant = '0', expText = '0'] = Math.abs(x)
		.toExponential(maxDigits - 1)
		.split('e');
	let digits = mant.replace('.', '').replace(/0+$/, '');
	if (digits === '') digits = '0';
	const e = Number(expText);
	const sign = x < 0 ? '-' : '';
	let body: string;
	if (e >= maxDigits || (e < 0 && -e - 1 + digits.length > maxDigits)) {
		const rest = digits.slice(1);
		const ee = Math.abs(e).toString().padStart(2, '0');
		body = `${digits[0]}${rest ? decimal + rest : ''}E${e < 0 ? '-' : '+'}${ee}`;
	} else if (e < 0) {
		body = `0${decimal}${'0'.repeat(-e - 1)}${digits}`;
	} else {
		const int = digits.slice(0, e + 1).padEnd(e + 1, '0');
		const frac = digits.slice(e + 1);
		body = frac ? `${int}${decimal}${frac}` : int;
	}
	return sign + body;
}

/** Replaces "." with the locale's decimal symbol in a plain digit string. */
export const localDecimal = (plain: string, loc: VbaLocale): string =>
	loc.decimal === '.' ? plain : plain.replace('.', loc.decimal);
