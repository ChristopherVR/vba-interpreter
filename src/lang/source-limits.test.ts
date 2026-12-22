import { describe, expect, it } from 'vitest';
import { parseModule } from './parse';

const messages = (source: string, basic = false) =>
	parseModule(source, { basic }).diagnostics.map((d) => `${d.span.start.line} ${d.message}`);

describe('the limits of the editor on source text', () => {
	it('takes names of 255 characters', () => {
		expect(messages(`Dim ${'a'.repeat(255)} As Long`)).toEqual([]);
		expect(messages(`Dim ${'a'.repeat(256)} As Long`)).toEqual(['1 Identifier too long']);
		expect(messages(`Dim ${'a'.repeat(256)} As Long`, true)).toEqual([]);
	});
	it('takes physical lines of 1023 characters, with any line end', () => {
		for (const end of ['\n', '\r\n', '\r']) {
			const line = (length: number) => `Dim a${end}'${'x'.repeat(length - 1)}${end}Dim b${end}`;
			expect(messages(line(1023))).toEqual([]);
			expect(messages(line(1024))).toEqual(['2 Line too long']);
			expect(messages(line(1024), true)).toEqual([]);
		}
	});
	it('counts each physical line of a continued one, and no hidden or inactive line', () => {
		const text = `"${'x'.repeat(900)}"`;
		expect(messages(`Const a = ${text} & _\n${text}`)).toEqual([]);
		expect(messages(`Attribute VB_Description = "${'x'.repeat(2000)}"\nDim a`)).toEqual([]);
		expect(messages(`#If False Then\n'${'x'.repeat(2000)}\n#End If`)).toEqual([]);
	});
	it('reads a source of many long lines in linear time, within the diagnostic cap', () => {
		const source = `'${'x'.repeat(1500)}\n`.repeat(2500);
		const start = performance.now();
		expect(parseModule(source).diagnostics).toHaveLength(1001);
		expect(performance.now() - start).toBeLessThan(5000);
	});
});
