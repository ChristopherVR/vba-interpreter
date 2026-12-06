import { describe, expect, it } from 'vitest';
import type { ProcedureDeclaration } from '../ast/declarations';
import type { ForStatement } from '../ast/statements';
import { DiagnosticBag } from '../diagnostics';
import { parseModule, tokenize } from '../parse';
import { resolveLimits } from '../limits';
import { Parser } from './parser';

const problems = (source: string) =>
	parseModule(source).diagnostics.map((d) => `${d.span.start.line}: ${d.message}`);

describe('For loops closed by a shared Next', () => {
	it('closes the inner loops with one Next, innermost first', () => {
		const { module, diagnostics } = parseModule(
			'Sub A()\nFor i = 1 To 2\nFor j = 1 To 2\nNext j, i\nEnd Sub',
		);
		expect(diagnostics).toEqual([]);
		const outer = (module.members[0] as ProcedureDeclaration).body[0] as ForStatement;
		expect(outer.nextCounter?.kind).toBe('Name');
		expect((outer.body[0] as ForStatement).nextCounter?.kind).toBe('Name');
	});
	it('reports a shared Next in the wrong order, or with too many counters, without hanging', () => {
		expect(problems('Sub A()\nFor i = 1 To 2\nFor j = 1 To 2\nNext i, j\nEnd Sub')).toContain(
			'4: Invalid Next control variable reference',
		);
		expect(problems('Sub A()\nFor i = 1 To 2\nNext i, j\nEnd Sub')).toEqual([
			'3: Next without For',
		]);
		expect(problems('Sub A()\nFor i = 1 To 2\nNext i,\nEnd Sub').length).toBeGreaterThan(0);
	});
	it('never writes the shared Next into the token list', () => {
		const { tokens } = tokenize('Sub A()\nFor i = 1 To 2\nFor j = 1 To 2\nNext j, i\nEnd Sub');
		const before = tokens.map((t) => t.text).join(' ');
		const parser = new Parser(tokens, new DiagnosticBag(100), resolveLimits());
		parser.module.parseMembers();
		expect(tokens.map((t) => t.text).join(' ')).toBe(before);
		expect(tokens.some((t) => t.kind === 'word' && t.synthetic)).toBe(false);
		expect(parser.cursor.stalls).toBe(0);
	});
});
