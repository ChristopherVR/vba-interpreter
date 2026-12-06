import { describe, expect, it } from 'vitest';
import { officeTable } from '../__fixtures__/helpers';
import { tokenize } from '../parse';
import type { NumberToken } from '../tokens';

interface LiteralCase {
	readonly literal: string;
	readonly type?: string;
	readonly value?: string;
	readonly error?: string;
}
const office = officeTable<{ cases: LiteralCase[] }>('office-literals');

/** Lexes `literal` alone: its number token and the diagnostics. */
function lexLiteral(literal: string) {
	const { tokens, diagnostics } = tokenize(literal);
	const numbers = tokens.filter((t): t is NumberToken => t.kind === 'number');
	return { token: numbers.length === 1 ? numbers[0] : undefined, diagnostics, tokens };
}

/** The exact value a token carries, as decimal text. */
function exactText(token: NumberToken): string {
	if (token.exact) {
		const { mantissa, scale } = token.exact;
		const negative = mantissa.startsWith('-');
		const digits = (negative ? mantissa.slice(1) : mantissa).padStart(scale + 1, '0');
		const whole = digits.slice(0, digits.length - scale);
		const fraction = digits.slice(digits.length - scale).replace(/0+$/, '');
		return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
	}
	return token.bigValue ?? String(token.value);
}

/** `text` (CStr output, maybe past the Double range when rounded) in scientific form. */
function scientific(text: string, digits: number): string {
	const match = /^(-?[\d.]+)(?:E([+-]\d+))?$/i.exec(text);
	if (!match) return text;
	const [mantissa, exponent] = Number(match[1])
		.toExponential(digits - 1)
		.split('e');
	return `${mantissa}e${Number(exponent) + Number(match[2] ?? 0)}`;
}

describe('number literals as the VBA editor types them (office-literals.json)', () => {
	it('gives every literal the type and value the editor does, or its Syntax error', () => {
		for (const item of office.cases) {
			// A leading minus is the unary operator: the literal is what follows it.
			const negated = item.literal.startsWith('-');
			const { token, diagnostics } = lexLiteral(negated ? item.literal.slice(1) : item.literal);
			const expected = negated ? item.value?.replace(/^-?/, (m) => (m ? '' : '-')) : item.value;
			if (item.error) {
				expect(
					diagnostics.map((d) => d.message),
					item.literal,
				).toContain('Syntax error');
				continue;
			}
			expect(diagnostics, item.literal).toEqual([]);
			expect(token?.literalType, item.literal).toBe(item.type);
			if (!token || expected === undefined) continue;
			if (item.type === 'Single' || item.type === 'Double') {
				// CStr shows 7 (Single) or 15 (Double) significant digits.
				const digits = item.type === 'Single' ? 7 : 15;
				expect(scientific(String(token.value), digits), item.literal).toBe(
					scientific(expected, digits),
				);
			} else expect(exactText(token), item.literal).toBe(expected);
		}
	});
	it('carries Currency exactly, rounding half to even past four places', () => {
		const exact = (literal: string) => lexLiteral(literal).token?.exact;
		expect(exact('922337203685477.5807@')).toEqual({ mantissa: '9223372036854775807', scale: 4 });
		expect(exact('1.23465@')).toEqual({ mantissa: '12346', scale: 4 });
		expect(exact('0.00015@')).toEqual({ mantissa: '2', scale: 4 });
		expect(exact('0.00005@')).toEqual({ mantissa: '0', scale: 4 });
		expect(exact('1.5')).toBeNull();
	});
	it('reads a point followed by an exponent as a Double, not member access', () => {
		for (const literal of ['1.e5', '1.E5', '1.d5', '1.e+5'])
			expect(lexLiteral(literal).token, literal).toMatchObject({
				value: 100_000,
				literalType: 'Double',
			});
		expect(lexLiteral('1.E5!').token?.literalType).toBe('Single');
		const member = tokenize('x = a.Name').tokens.map((t) => t.kind);
		expect(member).not.toContain('number');
	});
});
