import { describe, expect, it } from 'vitest';
import { body, show } from '../__fixtures__/helpers';
import { parseExpression, parseModule, tokenize } from '../parse';

const kinds = (source: string) => tokenize(source).tokens.map((t) => t.kind);
const problems = (lines: string) =>
	parseModule(`Sub T()\n${lines}\nEnd Sub`).diagnostics.map((d) => d.message);

describe('where # starts a file number', () => {
	it('reads a date after a member Print, Write or Close', () => {
		for (const line of ['Debug.Print #1/2/2003#', 'obj.Write #1/2/2003#', 'f.Close #1/2/2003#'])
			expect(kinds(line), line).toContain('date');
		expect(kinds('Print #1, x')).not.toContain('date');
	});
	it('takes file numbers only in file statements and Input(n, #f)', () => {
		expect(problems('Print #1, x\nWrite #1, x\nClose #1, #2\nWidth #1, 80')).toEqual([]);
		expect(problems('Line Input #1, s\nOpen "a" For Input As #1\nGet #1, , x')).toEqual([]);
		expect(problems('s = Input(5, #1)\ns = InputB$(5, #1)')).toEqual([]);
		const [assign] = body('s = Input(5, #1)');
		expect(assign?.kind === 'Assignment' && show(assign.value)).toBe('Input(5, #1)');
	});
	it('reports a # elsewhere, and a closed literal that is not a date, as a Syntax error', () => {
		for (const literal of ['#2/29/2001#', '#2/30/2003#', '#13/13/2003#', '#25:00#', '#1.2.2003#'])
			expect(problems(`x = ${literal}`), literal).toEqual(['Syntax error']);
		expect(problems('x = #5')).not.toEqual([]);
		expect(problems('x = EOF(#1)')).not.toEqual([]);
	});
	it('runs Print#1 written without a space as file output', () => {
		const [statement] = body('Print#1, "x"');
		expect(statement?.kind).toBe('Print');
	});
});

describe('statement starts', () => {
	it('reads Rem after a line number label', () => {
		expect(problems('10 Rem hi\nx = 1: Rem there')).toEqual([]);
		expect(tokenize('10 Rem hi').trivia.map((t) => t.kind)).toEqual(['rem']);
	});
	it('needs a space before a line continuation', () => {
		expect(parseExpression('1 + _\n 2').diagnostics).toEqual([]);
		expect(problems('x = 1+_\n 2')).not.toEqual([]);
	});
	it('needs a separator between statements', () => {
		expect(problems('For i = 1 To 2\ns = s & i Next')).toContain('Expected: end of statement');
		expect(problems('For i = 1 To 2\ns = s & i: Next')).toEqual([]);
	});
	it('rejects an omitted last argument', () => {
		expect(problems('F 1,')).toEqual(['Syntax error']);
		expect(problems('x = F(1, )')).toEqual(['Syntax error']);
		expect(problems('x = F(1, , 3)')).toEqual([]);
	});
});
