// Every parse loop must consume a token per iteration (see `ParseLoop`). This feeds the parser
// seeded random statement soup and checks that no loop ever needed the stall recovery: a loop
// that would spin without it is a bug even though the guard keeps it from hanging.
import { describe, expect, it } from 'vitest';
import { DiagnosticBag } from '../diagnostics';
import { resolveLimits } from '../limits';
import { tokenize } from '../parse';
import { Parser } from './parser';

const WORDS = [
	'Sub A()',
	'End Sub',
	'Function F()',
	'End Function',
	'Property Get P()',
	'End Property',
	'For i = 1 To 2',
	'For Each x In y',
	'Next',
	'Next i',
	'Next i, j',
	'Next ,',
	',',
	'If x Then',
	'Else',
	'ElseIf y Then',
	'End If',
	'Select Case x',
	'Case 1',
	'Case Else',
	'End Select',
	'Do',
	'Loop',
	'Loop Until x',
	'While x',
	'Wend',
	'With x',
	'End With',
	'End',
	'Type T',
	'End Type',
	'Enum E',
	'End Enum',
	'Dim a As Long',
	'Public',
	'Private',
	'Static',
	'x = 1',
	'Foo 1,',
	':',
	'\n',
	'#',
	'#1/2#',
	'#If 1 Then',
	'#Else',
	'#End If',
	'Print #1, x',
	'Input(1, #2)',
	'(',
	')',
	'.',
	'!',
	'=',
	'Then',
	'To',
	'Step',
	'GoTo',
	'10',
	'Label:',
	'Call',
	'Set',
	'ReDim',
	'On Error',
	'Resume',
	'Exit',
	'Open',
	'As',
	'Close',
	'Line Input',
	'Debug.Print',
	'_',
	'"s"',
	"'c",
];

/** A small deterministic generator (mulberry32). */
function random(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

describe('parse loops always advance', () => {
	it('never stalls on random statement soup', () => {
		const next = random(20261206);
		const limits = resolveLimits();
		for (let n = 0; n < 3000; n++) {
			const parts: string[] = [];
			const length = 1 + Math.floor(next() * 24);
			for (let i = 0; i < length; i++)
				parts.push(WORDS[Math.floor(next() * WORDS.length)] as string);
			const source = parts.join(next() < 0.5 ? ' ' : '\n');
			const { tokens } = tokenize(source, { currentYear: 2026 });
			const parser = new Parser(tokens, new DiagnosticBag(limits.maxDiagnostics), limits);
			const start = performance.now();
			parser.module.parseMembers();
			expect(performance.now() - start, source).toBeLessThan(1500);
			expect(parser.cursor.stalls, source).toBe(0);
		}
	});
});
