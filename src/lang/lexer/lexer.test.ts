import { describe, expect, it } from 'vitest';
import { tokenize } from '../parse';
import type { NumberToken, Token } from '../tokens';

const significant = (source: string) =>
	tokenize(source, { currentYear: 2026 }).tokens.filter(
		(t) => t.kind !== 'newline' && t.kind !== 'eof',
	);
const one = (source: string): Token => {
	const tokens = significant(source);
	expect(tokens).toHaveLength(1);
	return tokens[0] as Token;
};
const number = (source: string) => {
	const token = one(source) as NumberToken;
	expect(token.kind).toBe('number');
	return { value: token.value, type: token.literalType, big: token.bigValue };
};
const diagnostics = (source: string) => tokenize(source).diagnostics.map((d) => d.code);

describe('number literals', () => {
	it('types decimal integers by size', () => {
		expect(number('0')).toEqual({ value: 0, type: 'Integer', big: null });
		expect(number('32767')).toMatchObject({ type: 'Integer' });
		expect(number('32768')).toMatchObject({ value: 32768, type: 'Long' });
		expect(number('2147483648')).toMatchObject({ type: 'Double' });
	});
	it('applies type suffixes', () => {
		expect(number('5%').type).toBe('Integer');
		expect(number('5&').type).toBe('Long');
		expect(number('5^').type).toBe('LongLong');
		expect(number('5!').type).toBe('Single');
		expect(number('5#').type).toBe('Double');
		expect(number('5@').type).toBe('Currency');
		expect(number('9223372036854775807^')).toEqual({
			value: 9223372036854775807,
			type: 'LongLong',
			big: '9223372036854775807',
		});
	});
	it("reads hex and octal with two's complement wrap", () => {
		expect(number('&HFF')).toMatchObject({ value: 255, type: 'Integer' });
		expect(number('&HFFFF')).toMatchObject({ value: -1, type: 'Integer' });
		expect(number('&H8000')).toMatchObject({ value: -32768, type: 'Integer' });
		expect(number('&HFFFF&')).toMatchObject({ value: 65535, type: 'Long' });
		expect(number('&HFFFFFFFF')).toMatchObject({ value: -1, type: 'Long' });
		expect(number('&H10000')).toMatchObject({ value: 65536, type: 'Long' });
		expect(number('&O17')).toMatchObject({ value: 15, type: 'Integer' });
		expect(number('&17')).toMatchObject({ value: 15, type: 'Integer' });
		expect(number('&hFFFFFFFFFFFFFFFF^')).toMatchObject({ value: -1, type: 'LongLong' });
	});
	it('reads floating literals, D exponents and Currency', () => {
		expect(number('1.5')).toMatchObject({ value: 1.5, type: 'Double' });
		expect(number('.25')).toMatchObject({ value: 0.25, type: 'Double' });
		expect(number('1E3')).toMatchObject({ value: 1000, type: 'Double' });
		expect(number('1.5e-2')).toMatchObject({ value: 0.015, type: 'Double' });
		expect(number('2D2')).toMatchObject({ value: 200, type: 'Double' });
		expect(number('1.5!')).toMatchObject({ type: 'Single' });
		expect(number('12.3456@')).toMatchObject({ value: 12.3456, type: 'Currency' });
	});
	it('reports overflow and mismatched suffixes, keeping the token', () => {
		expect(diagnostics('40000%')).toEqual(['overflow']);
		expect(diagnostics('3000000000&')).toEqual(['overflow']);
		expect(diagnostics('&H10000%')).toEqual(['overflow']);
		expect(diagnostics('1.5%')).toEqual(['invalid-number']);
		expect(diagnostics('1' + '0'.repeat(400) + '&')).toEqual(['overflow']);
	});
	it('treats & before an operand as concatenation', () => {
		const tokens = significant('a&b');
		expect(tokens.map((t) => t.kind)).toEqual(['word', 'punct', 'word']);
	});
});

describe('strings, names and punctuation', () => {
	it('unescapes doubled quotes and reports unterminated strings', () => {
		expect(one('"say ""hi"""')).toMatchObject({ kind: 'string', value: 'say "hi"' });
		expect(tokenize('"open').diagnostics[0]?.code).toBe('unterminated-string');
	});
	it('reads names with suffixes, foreign names and keywords', () => {
		expect(one('Left$')).toMatchObject({ kind: 'word', name: 'Left', suffix: '$', keyword: null });
		expect(one('If')).toMatchObject({ keyword: 'if' });
		expect(one('[My Name]')).toMatchObject({ name: 'My Name', bracketed: true, keyword: null });
		expect(one('[If]')).toMatchObject({ name: 'If', keyword: null });
		expect(one('Größe')).toMatchObject({ name: 'Größe' });
		expect(one('x_1')).toMatchObject({ name: 'x_1' });
	});
	it('tells a ! suffix from the bang operator', () => {
		expect(significant('rs!Name').map((t) => t.text)).toEqual(['rs', '!', 'Name']);
		expect(significant('x! = 1')[0]).toMatchObject({ name: 'x', suffix: '!' });
	});
	it('normalises reversed comparison operators', () => {
		expect(
			significant('a =< b => c >< d')
				.filter((t) => t.kind === 'punct')
				.map((t) => (t.kind === 'punct' ? t.value : '')),
		).toEqual(['<=', '>=', '<>']);
		expect(significant('f(a:=1)').map((t) => t.text)).toEqual(['f', '(', 'a', ':=', '1', ')']);
	});
	it('reports invalid characters', () => {
		expect(tokenize('x = $').diagnostics.map((d) => d.code)).toEqual(['invalid-character']);
		expect(tokenize('[abc').diagnostics.map((d) => d.code)).toEqual(['unterminated-identifier']);
	});
});

describe('lines, comments and continuations', () => {
	it('joins continued lines into one logical line', () => {
		const { tokens, trivia } = tokenize('x = 1 + _\n    2\ny = 3');
		expect(tokens.filter((t) => t.kind === 'newline')).toHaveLength(2);
		expect(trivia.map((t) => t.kind)).toEqual(['continuation']);
		const two = tokens.find((t) => t.text === '2');
		expect(two).toMatchObject({
			afterContinuation: true,
			lineStart: false,
			span: { start: { line: 2, column: 5 } },
		});
	});
	it('keeps comments, Rem lines and continued comments as trivia', () => {
		const { tokens, trivia } = tokenize(
			"x = 1 ' note _\n  still comment\nRem whole line\ny = 2: Rem tail",
		);
		expect(trivia.map((t) => t.kind)).toEqual(['comment', 'rem', 'rem']);
		expect(tokens.filter((t) => t.kind === 'word').map((t) => t.text)).toEqual(['x', 'y']);
	});
	it('handles CR, LF and CRLF line ends', () => {
		const { tokens } = tokenize('a\r\nb\rc\nd');
		expect(tokens.filter((t) => t.kind === 'word').map((t) => t.span.start.line)).toEqual([
			1, 2, 3, 4,
		]);
	});
	it('marks the first token of each line', () => {
		const { tokens } = tokenize('a b\nc');
		expect(tokens.filter((t) => t.kind === 'word').map((t) => t.lineStart)).toEqual([
			true,
			false,
			true,
		]);
	});
	it('reports too many line continuations', () => {
		const source = `x = 1${' + _\n 1'.repeat(25)}`;
		expect(tokenize(source).diagnostics.map((d) => d.code)).toEqual([
			'too-many-line-continuations',
		]);
		expect(tokenize(`x = 1${' + _\n 1'.repeat(24)}`).diagnostics).toEqual([]);
	});
	it('lexes directives only at the start of a line', () => {
		expect(significant('#If Win64 Then')[0]).toMatchObject({ kind: 'directive', directive: 'if' });
		expect(significant('  #Const X = 1')[0]).toMatchObject({
			kind: 'directive',
			directive: 'const',
		});
	});
});

describe('date literals and #', () => {
	it('reads date literals in expressions', () => {
		expect(one('#1/2/2003#')).toMatchObject({
			kind: 'date',
			parts: { year: 2003, month: 1, day: 2 },
		});
	});
	it('keeps # as a file number after file statements', () => {
		expect(significant('Seek #1, 3#').map((t) => t.kind)).toEqual([
			'word',
			'punct',
			'number',
			'punct',
			'number',
		]);
		expect(significant('Print #f, "a#"').map((t) => t.kind)).toEqual([
			'word',
			'punct',
			'word',
			'punct',
			'string',
		]);
	});
	it('falls back to # punctuation when the text is not a date', () => {
		expect(significant('Close #1, #2').filter((t) => t.kind === 'date')).toEqual([]);
	});
});
