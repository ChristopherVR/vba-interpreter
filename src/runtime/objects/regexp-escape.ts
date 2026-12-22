// Character escapes of VBScript patterns (see regexp-syntax.ts for the grammar): \f \n \r \t \v,
// \b in a class (backspace), \xHH and \uHHHH (without their digits "x" and "u"), \c and a letter,
// a legacy octal escape up to \377, and any other character standing for itself.
//
// \c before anything but a letter is "c": "The value of x must be in the range of A-Z or a-z. If
// not, c is assumed to be a literal 'c' character." (Microsoft's scripting reference, "Regular
// Expression Syntax", https://learn.microsoft.com/en-us/previous-versions/1400241x(v=vs.80)).

export const isOctal = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '7';
const isHex = (s: string): boolean => /^[0-9A-Fa-f]+$/.test(s);
const isLetter = (c: string | undefined): boolean => c !== undefined && /^[A-Za-z]$/.test(c);
const SIMPLE: Readonly<Record<string, number>> = { f: 12, n: 10, r: 13, t: 9, v: 11 };

/** The escape at `pos` (just after the "\"): the code unit it stands for and where it ends. */
export function characterEscape(
	s: string,
	pos: number,
	inClass: boolean,
): { unit: number; end: number } {
	const c = s[pos] as string;
	pos++;
	if (c in SIMPLE) return { unit: SIMPLE[c] as number, end: pos };
	if (inClass && c === 'b') return { unit: 8, end: pos };
	if (c === 'x' || c === 'u') {
		const n = c === 'x' ? 2 : 4;
		const digits = s.slice(pos, pos + n);
		if (digits.length === n && isHex(digits)) return { unit: parseInt(digits, 16), end: pos + n };
		return { unit: c.charCodeAt(0), end: pos };
	}
	if (c === 'c') {
		const letter = s[pos];
		if (!isLetter(letter)) return { unit: c.charCodeAt(0), end: pos };
		return { unit: (letter as string).charCodeAt(0) & 31, end: pos + 1 };
	}
	if (isOctal(c)) {
		// A legacy octal escape: up to three digits, at most \377.
		let digits = c;
		if (isOctal(s[pos])) {
			digits += s[pos++];
			if (c <= '3' && isOctal(s[pos])) digits += s[pos++];
		}
		return { unit: parseInt(digits, 8), end: pos };
	}
	return { unit: c.charCodeAt(0), end: pos };
}
