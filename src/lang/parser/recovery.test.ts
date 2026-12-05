import { describe, expect, it } from 'vitest';
import type { ProcedureDeclaration } from '../ast/declarations';
import { parseModule } from '../parse';

const problems = (source: string) =>
	parseModule(source).diagnostics.map((d) => `${d.span.start.line}: ${d.message}`);

describe('error recovery', () => {
	it('reports a bad statement and keeps parsing the rest', () => {
		const { module, diagnostics } = parseModule(
			'Sub A()\n  x = = 1\n  y = 2\nEnd Sub\nSub B()\nEnd Sub',
		);
		expect(diagnostics.map((d) => d.message)).toEqual(['Expected: expression']);
		expect(module.members.map((m) => m.kind === 'ProcedureDeclaration' && m.name.name)).toEqual([
			'A',
			'B',
		]);
		expect((module.members[0] as ProcedureDeclaration).body.map((s) => s.kind)).toEqual([
			'Assignment',
			'Assignment',
		]);
	});
	it('reports missing block ends with VBA messages', () => {
		expect(problems('Sub A()\nIf x Then\n y = 1\nEnd Sub')).toEqual(['2: Block If without End If']);
		expect(problems('Sub A()\nFor i = 1 To 2\nEnd Sub')).toEqual(['2: For without Next']);
		expect(problems('Sub A()\nDo\nEnd Sub')).toEqual(['2: Do without Loop']);
		expect(problems('Sub A()\nWhile x\nEnd Sub')).toEqual(['2: While without Wend']);
		expect(problems('Sub A()\nWith x\nEnd Sub')).toEqual(['2: With without End With']);
		expect(problems('Sub A()\nSelect Case x\nEnd Sub')).toEqual([
			'2: Select Case without End Select',
		]);
	});
	it('reports stray block ends and skips them', () => {
		expect(
			problems('Sub A()\nNext\nLoop\nWend\nEnd If\nEnd With\nEnd Select\nCase 1\nElse\nEnd Sub'),
		).toEqual([
			'2: Next without For',
			'3: Loop without Do',
			'4: Wend without While',
			'5: End If without block If',
			'6: End With without With',
			'7: End Select without Select Case',
			'8: Case without Select Case',
			'9: Else without If',
		]);
	});
	it('closes inner blocks at an outer terminator', () => {
		const { module, diagnostics } = parseModule(
			'Sub A()\nFor i = 1 To 2\n If x Then\n  y = 1\nNext\nEnd Sub',
		);
		expect(diagnostics.map((d) => d.message)).toEqual(['Block If without End If']);
		const loop = (module.members[0] as ProcedureDeclaration).body[0];
		expect(loop).toMatchObject({ kind: 'For', nextCounter: null });
	});
	it('reports a missing End Sub at the next procedure', () => {
		const { module, diagnostics } = parseModule('Sub A()\n x = 1\nSub B()\nEnd Sub');
		expect(diagnostics.map((d) => d.message)).toEqual(['Expected: End Sub']);
		expect(module.members).toHaveLength(2);
		expect(problems('Function F()\nEnd Sub')).toEqual(['2: Expected: End Function']);
		expect(problems('Sub A()')).toEqual(['1: Expected: End Sub']);
	});
	it('reports statements outside procedures and declarations inside them', () => {
		expect(problems('x = 1\nMsgBox "a"\nSub A()\nPublic y As Long\nEnd Sub')).toEqual([
			'1: Invalid outside procedure',
			'2: Invalid outside procedure',
			'4: Invalid inside procedure',
		]);
	});
	it('reports junk after a statement', () => {
		expect(problems('Sub A()\nx = 1 2\nExit Sub Now\nEnd Sub')).toEqual([
			'2: Expected: end of statement',
			'3: Expected: end of statement',
		]);
	});
	it('reports a call written with parentheses around several arguments', () => {
		expect(problems('Sub A()\nMsgBox("a", 1)\nEnd Sub')).toEqual(['2: Expected: =']);
	});
	it('gives a partial tree for a truncated module', () => {
		const { module, diagnostics } = parseModule('Sub A()\n If x Then\n  For i = 1 To');
		expect(diagnostics.length).toBeGreaterThan(0);
		expect(module.members[0]).toMatchObject({
			kind: 'ProcedureDeclaration',
			body: [{ kind: 'If' }],
		});
	});
	it('never throws on random junk', () => {
		const junk = [
			'(((',
			')))',
			'End',
			'Sub',
			'If Then Else',
			'#If',
			'"',
			"'",
			'[',
			'&H',
			':::',
			'Next ,,,',
			'Case Is',
			'For Each In',
			'Dim As',
			'Type\nEnd Enum',
		];
		for (const source of junk) expect(() => parseModule(source)).not.toThrow();
		let seed = 7;
		const alphabet = [
			'Sub ',
			'End ',
			'If ',
			'Then ',
			'Else ',
			'For ',
			'Next ',
			'(',
			')',
			',',
			':',
			'\n',
			'x',
			'1',
			'"s"',
			'=',
			'.',
			'!',
			'#',
			'_ \n',
			'Do ',
			'Loop ',
			'Select ',
			'Case ',
			'With ',
			"'c\n",
			'Type ',
			'Enum ',
		];
		for (let round = 0; round < 200; round++) {
			let source = '';
			for (let i = 0; i < 60; i++) {
				seed = (seed * 1103515245 + 12345) % 2147483648;
				source += alphabet[seed % alphabet.length];
			}
			expect(() => parseModule(source), source).not.toThrow();
		}
	});
});
